package appgateway

import (
	"context"
	"encoding/json"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"video-canvas/internal/provider"
)

// 任务编号必须是单一路径段，不能让上游返回值改变中继目标。
var videoID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,255}$`)

type videoResult struct {
	ID       string          `json:"id"`
	TaskID   string          `json:"task_id"`
	Status   string          `json:"status"`
	Progress json.RawMessage `json:"progress"`
	Error    json.RawMessage `json:"error"`
}

func videoCreated(resp *http.Response) (*provider.SubmitResult, error) {
	var v videoResult
	if err := decode(resp, &v, 5<<20, true); err != nil {
		return nil, err
	}
	if v.ID == "" {
		v.ID = v.TaskID
	}
	if v.failed() || !videoID.MatchString(v.ID) {
		return nil, statusError(0, v.Error)
	}
	return &provider.SubmitResult{ProviderTaskID: v.ID}, nil
}

func (v videoResult) failed() bool {
	switch strings.ToLower(v.Status) {
	case "failed", "error", "cancelled", "canceled", "expired":
		return true
	}
	return false
}

func (v videoResult) result() (*provider.QueryResult, error) {
	q := &provider.QueryResult{}
	if n, err := strconv.Atoi(strings.Trim(string(v.Progress), `"%`)); err == nil && n >= 0 && n <= 100 {
		q.Progress = &n
	}
	if v.failed() {
		failure := statusError(0, v.Error)
		q.Status = provider.StatusFailed
		q.ErrorClass = failure.Class
		q.ErrorCode = failure.Code
		q.ErrorMessage = failure.Message
		return q, nil
	}
	switch strings.ToLower(v.Status) {
	case "queued", "pending", "submitted", "waiting":
		q.Status = provider.StatusQueued
	case "running", "processing", "in_progress":
		q.Status = provider.StatusRunning
	case "completed", "succeeded", "success":
		q.Status = provider.StatusSucceeded
	default:
		return nil, statusError(0, v.Error)
	}
	return q, nil
}

func (e *executor) get(ctx context.Context, user uint64, path string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, path, nil)
	if err != nil {
		return nil, invalid("视频查询路径无效")
	}
	return e.send(ctx, user, req)
}

func (e *executor) Query(ctx context.Context, s *provider.Snapshot, task provider.TaskRef) (*provider.QueryResult, error) {
	t, err := resolve(s, task)
	if err != nil {
		return nil, err
	}
	if s.Model.Kind != "video" || !videoID.MatchString(t.ProviderTaskID) {
		return nil, invalid("网关视频任务无效")
	}
	path := "/v1/videos/" + t.ProviderTaskID
	resp, err := e.get(ctx, t.UserID, path)
	if err != nil {
		return nil, err
	}
	var v videoResult
	err = decode(resp, &v, 5<<20, false)
	_ = resp.Body.Close()
	if err != nil {
		return nil, err
	}
	q, err := v.result()
	if err != nil || q.Status != provider.StatusSucceeded {
		return q, err
	}
	// 只从原任务的内容接口取视频，不转发鉴权到上游提供的 URL。
	content, err := e.get(ctx, t.UserID, path+"/content")
	if err != nil {
		return nil, err
	}
	defer content.Body.Close()
	q.Outputs, err = e.binary(ctx, t, "video", content)
	if err != nil {
		return nil, err
	}
	return q, nil
}
