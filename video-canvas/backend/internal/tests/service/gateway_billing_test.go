package service_test

import (
	"context"
	"strings"
	"testing"

	"video-canvas/internal/marketing"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/service"
	"video-canvas/internal/service/stepfake"
	"video-canvas/internal/stepkit"
)

func enableGatewayBilling(t *testing.T) {
	t.Helper()
	t.Setenv("OMWAI_GATEWAY_URL", "https://gateway.example")
	t.Setenv("OMWAI_SERVICE_SECRET", strings.Repeat("a", 32))
}

func (f *fakeTaskRepo) LockGenerationUser(context.Context, uint64) error {
	return f.errs["LockGenerationUser"]
}

func TestGatewayBillingGeneration(t *testing.T) {
	enableGatewayBilling(t)
	env := newTaskSvcEnv(defaultTaskLimits())
	ctx := t.Context()
	limited := validCreateReq()
	limit := 1
	limited.Collaboration = &model.CanvasGenerationBinding{Epoch: 1, Revision: 1, MaxCredits: &limit}
	_, budgetErr := env.svc.Create(ctx, 1, "limited", limited)
	assertTaskCode(t, budgetErr, errcode.ErrGenerationBudget.Code)
	env.repo.errs["LockGenerationUser"] = context.Canceled
	if _, err := createSingle(ctx, env.svc, 1, "first", validCreateReq()); err == nil {
		t.Fatal("用户锁失败不应创建任务")
	}
	delete(env.repo.errs, "LockGenerationUser")
	v, err := createSingle(ctx, env.svc, 1, "first", validCreateReq())
	if err != nil || v.Credits != 0 {
		t.Fatalf("创建失败或产生本地费用：%+v %v", v, err)
	}
	env.repo.addTask(model.GenerationTask{UserID: 1, Status: model.TaskRunning})
	replay, err := createSingle(ctx, env.svc, 1, "first", validCreateReq())
	if err != nil || replay.ID != v.ID || len(env.repo.enqueued) != 1 {
		t.Fatalf("幂等重试异常：%+v %v", replay, err)
	}
	_, err = createSingle(ctx, env.svc, 1, "second", validCreateReq())
	assertTaskCode(t, err, errcode.ErrTooManyTasks.Code)
	canceled, err := env.svc.Cancel(ctx, 1, uint64(v.ID))
	if err != nil || canceled.Status != model.TaskCanceled || len(env.repo.ledger) != 0 || len(env.repo.credits) != 0 {
		t.Fatalf("取消或账户状态异常：%+v %v", canceled, err)
	}
}

func TestGatewayBillingComplete(t *testing.T) {
	enableGatewayBilling(t)
	env := newTaskSvcEnv(defaultTaskLimits())
	task := env.repo.addTask(model.GenerationTask{UserID: 1, AgentRunID: 10, Status: model.TaskFinalizing, Credits: 7})
	for _, want := range []bool{true, false} {
		applied, err := env.svc.Complete(t.Context(), task, nil, nil)
		if err != nil || applied != want {
			t.Fatalf("任务完成 CAS 异常：%v %v", applied, err)
		}
	}
	got := env.repo.tasks[task.ID]
	if got.Status != model.TaskSucceeded || got.ChargedCredits == nil || *got.ChargedCredits != 0 || len(env.repo.agentNotified) != 1 || len(env.repo.ledger) != 0 {
		t.Fatalf("任务终态、通知或扣费异常：%+v", got)
	}
}

func TestGatewayBillingDrama(t *testing.T) {
	enableGatewayBilling(t)
	r := newDramaMemory()
	r.credit.Balance = 0
	dramaAddEpisode(r, 1, "")
	s, _ := dramaTestService(r, &dramaTextStreamer{}, nil)
	j, err := s.CreateJob(t.Context(), 7, 1, &model.DramaJobReq{Step: "scripts", Episodes: []int{1}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.CancelJob(t.Context(), 7, 1, uint64(j.ID)); err != nil {
		t.Fatal(err)
	}
	if r.jobs[0].Status != "canceled" || r.jobs[0].FrozenCredits != 0 || len(r.ledger) != 0 {
		t.Fatalf("剧本取消未推进或产生本地流水：%s %+v", r.jobs[0].Status, r.ledger)
	}
}

func TestGatewayBillingMarketingQuote(t *testing.T) {
	enableGatewayBilling(t)
	models := stepfake.NewModels()
	models.Snapshots["text-a"] = stepfake.TextModel("text-a", true, true, 2)
	steps := stepkit.NewRegistry()
	marketing.RegisterSteps(steps)
	s := service.NewMarketingService(service.MarketingDeps{Models: models, Steps: steps, Resolver: stepkit.NewResolver(emptyBindings{}, stepfake.NewLibrary())})
	q, err := s.Quote(t.Context(), 1, &model.MarketingQuoteReq{Settings: mktSettings()})
	if err != nil || q.Credits != 0 || len(q.Steps) != 2 {
		t.Fatalf("应保留环节且不预扣积分：%+v %v", q, err)
	}
}

func TestGatewayBillingMarketing(t *testing.T) {
	enableGatewayBilling(t)
	env := newMktEnv(t, 1)
	v := env.createProject(mktSettings())
	env.runRound(&v.Rounds[0])
	r := env.project(v.ID).Rounds[0]
	if r.Status != model.MarketingRoundReady || r.Frozen != 0 || r.Charged != 0 || env.ledgerSum(model.LedgerFreeze) != 0 {
		t.Fatalf("营销轮次异常：%s frozen=%d charged=%d", r.Status, r.Frozen, r.Charged)
	}
}
