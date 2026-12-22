package appgateway_test

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/provider"
	"video-canvas/internal/provider/appgateway"
)

type relay func(uint64, *http.Request) (*http.Response, error)

func (f relay) Relay(_ context.Context, uid uint64, r *http.Request) (*http.Response, error) {
	return f(uid, r)
}

func response(mime, body string) *http.Response {
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {mime}}, Body: io.NopCloser(strings.NewReader(body))}
}

func snapshot(kind string) *provider.Snapshot {
	s := &provider.Snapshot{Channel: provider.ChannelSnapshot{Key: "omwai_gateway", Settings: map[string]any{"user_id": "42", "key": "SECRET"}, Headers: map[string]string{"Authorization": "SECRET"}}, Model: provider.ModelSnapshot{Kind: kind, UpstreamModel: "real"}}
	s.Model.Capabilities.System = "system"
	return s
}

func input() provider.SubmitInput {
	return provider.SubmitInput{Task: provider.TaskRef{ID: 11, UserID: 42}, Input: map[string]any{"prompt": "hello", "group": "SECRET", "api_key": "SECRET", "model": "SECRET"}}
}

func post(t *testing.T, r *http.Request, uid uint64, path string) string {
	t.Helper()
	if uid != 42 || r.Method != "POST" || r.URL.String() != path || r.Header.Get("Idempotency-Key") == "" || r.Header.Get("Authorization") != "" {
		t.Fatalf("请求不符合约定：%v %v", uid, r)
	}
	body, err := io.ReadAll(r.Body)
	if err != nil || strings.Contains(string(body), "SECRET") || !strings.Contains(string(body), `"model":"real"`) {
		t.Fatalf("请求体错误：%s %v", body, err)
	}
	return string(body)
}

type store struct {
	provider.AssetStore
	t *testing.T
}

func (s store) Open(_ context.Context, uid, id uint64) (*provider.AssetFile, error) {
	if uid != 42 || id != 7 {
		return nil, provider.ErrAssetNotFound
	}
	return &provider.AssetFile{Asset: &model.Asset{Kind: "image", MimeType: "image/png"}, Body: io.NopCloser(strings.NewReader("PNG")), URL: "SECRET"}, nil
}

func (s store) SaveGenerated(_ context.Context, in provider.SaveGeneratedInput) (*model.Asset, string, error) {
	b, err := io.ReadAll(in.Body)
	want := in.Kind
	if in.Kind == "image" {
		want = "\x89PNG\r\n\x1a\n"
	}
	if err != nil || in.UserID != 42 || in.TaskID != 11 || string(b) != want || !strings.HasPrefix(in.MimeType, in.Kind+"/") {
		s.t.Fatalf("保存参数错误：%+v %s", in, b)
	}
	return &model.Asset{ID: 88, MimeType: in.MimeType, Width: 12, DurationMs: 43}, "local", nil
}

func TestText(t *testing.T) {
	var keys []string
	c := relay(func(uid uint64, r *http.Request) (*http.Response, error) {
		b := post(t, r, uid, "/v1/chat/completions")
		for _, part := range []string{`"role":"system"`, `"role":"user"`, "hello", "data:image/png;base64,UE5H"} {
			if !strings.Contains(b, part) {
				t.Fatal(b)
			}
		}
		keys = append(keys, r.Header.Get("Idempotency-Key"))
		return response("application/json", `{"choices":[{"message":{"content":"answer"}}],"usage":{"prompt_tokens":2,"completion_tokens":3}}`), nil
	})
	e := appgateway.New(c, store{t: t}, nil)
	in := input()
	in.Input["images"] = []any{"7"}
	for _, id := range []uint64{11, 11, 12} {
		in.Task.ID = id
		res, err := e.Submit(t.Context(), snapshot("text"), in)
		if err != nil {
			t.Fatal(err)
		}
		o := res.Immediate.Outputs[0]
		if o.Type != provider.OutputText || o.Text != "answer" || o.Usage.InputTokens != 2 || o.Usage.OutputTokens != 3 {
			t.Fatal(o)
		}
	}
	if keys[0] != keys[1] || keys[0] == keys[2] {
		t.Fatal(keys)
	}
}

func TestMedia(t *testing.T) {
	for _, kind := range []string{"image", "audio"} {
		t.Run(kind, func(t *testing.T) {
			c := relay(func(uid uint64, r *http.Request) (*http.Response, error) {
				if kind == "audio" {
					b := post(t, r, uid, "/v1/audio/speech")
					if !strings.Contains(b, `"input":"hello"`) || !strings.Contains(b, `"voice":"alloy"`) {
						t.Fatal(b)
					}
					return response("audio/mpeg", "audio"), nil
				}
				b := post(t, r, uid, "/v1/images/generations")
				if !strings.Contains(b, "data:image/png;base64,UE5H") {
					t.Fatal(b)
				}
				return response("application/json", `{"data":[{"b64_json":"iVBORw0KGgo="},{"url":"https://example.org/a.png"}]}`), nil
			})
			s := store{t: t}
			in := input()
			if kind == "image" {
				in.Input["images"] = []uint64{7}
			} else {
				in.Input["voice"] = "alloy"
			}
			res, err := appgateway.New(c, s, s).Submit(t.Context(), snapshot(kind), in)
			if err != nil {
				t.Fatal(err)
			}
			o := res.Immediate.Outputs[0]
			if o.Type != provider.OutputAsset || o.AssetID != 88 || o.AssetURL != "local" || o.Width != 12 || o.DurationMs != 43 {
				t.Fatal(o)
			}
			if kind == "image" && res.Immediate.Outputs[1].Type != provider.OutputURL {
				t.Fatal(res)
			}
		})
	}
}

type rejectSave struct{ t *testing.T }

func (s rejectSave) SaveGenerated(context.Context, provider.SaveGeneratedInput) (*model.Asset, string, error) {
	s.t.Fatal("无效批次不应保存任何图片")
	return nil, "", nil
}

func TestInvalidImageBatch(t *testing.T) {
	c := relay(func(uint64, *http.Request) (*http.Response, error) {
		return response("application/json", `{"data":[{"b64_json":"iVBORw0KGgo="},{"b64_json":"aW1hZ2U="}]}`), nil
	})
	_, err := appgateway.New(c, nil, rejectSave{t}).Submit(t.Context(), snapshot("image"), input())
	if err == nil || provider.ClassOf(err) != provider.ClassTerminal {
		t.Fatal(err)
	}
}

func TestVideoFailure(t *testing.T) {
	c := relay(func(uid uint64, r *http.Request) (*http.Response, error) {
		if r.Method == "POST" {
			post(t, r, uid, "/v1/videos")
			return response("application/json", `{"task_id":"task_2","status":"queued"}`), nil
		}
		if r.URL.Path != "/v1/videos/task_2" {
			t.Fatal(r.URL)
		}
		return response("application/json", `{"status":"failed","error":{"code":"content_policy_violation","message":"SECRET"}}`), nil
	})
	e := appgateway.New(c, nil, nil)
	s := snapshot("video")
	in := input()
	r, err := e.Submit(t.Context(), s, in)
	if err != nil {
		t.Fatal(err)
	}
	in.Task.ProviderTaskID = r.ProviderTaskID
	q, err := e.Query(t.Context(), s, in.Task)
	if err != nil || q.Status != provider.StatusFailed || q.ErrorClass != provider.ClassModeration || strings.Contains(q.ErrorMessage, "SECRET") {
		t.Fatal(q, err)
	}
}

func TestVideo(t *testing.T) {
	count := 0
	c := relay(func(uid uint64, r *http.Request) (*http.Response, error) {
		count++
		if uid != 42 || r.Header.Get("Authorization") != "" {
			t.Fatal(uid, r)
		}
		if count == 1 {
			if r.Method != "POST" || r.URL.String() != "/v1/videos" || r.Header.Get("Idempotency-Key") == "" || r.FormValue("model") != "real" || r.FormValue("seconds") != "8" {
				t.Fatal(r)
			}
			f, _, err := r.FormFile("input_reference")
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			b, _ := io.ReadAll(f)
			if string(b) != "PNG" {
				t.Fatal(string(b))
			}
			return response("application/json", `{"id":"task_1"}`), nil
		}
		if r.Method != "GET" || r.Header.Get("Idempotency-Key") != "" {
			t.Fatal(r)
		}
		if count == 4 && r.URL.String() == "/v1/videos/task_1/content" {
			return response("video/mp4", "video"), nil
		}
		if r.URL.String() != "/v1/videos/task_1" {
			t.Fatal(r.URL)
		}
		if count == 2 {
			return response("application/json", `{"status":"in_progress","progress":37}`), nil
		}
		return response("application/json", `{"status":"completed"}`), nil
	})
	s := store{t: t}
	e := appgateway.New(c, s, s)
	in := input()
	in.Input["duration"] = 8
	in.Input["images"] = []uint64{7}
	snap := snapshot("video")
	res, err := e.Submit(t.Context(), snap, in)
	if err != nil {
		t.Fatal(err)
	}
	task := provider.TaskRef{ID: 11, ProviderTaskID: res.ProviderTaskID}
	q, err := e.Query(t.Context(), snap, task)
	if err != nil || q.Status != provider.StatusRunning || *q.Progress != 37 {
		t.Fatal(q, err)
	}
	q, err = e.Query(t.Context(), snap, task)
	if err != nil || q.Status != provider.StatusSucceeded || q.Outputs[0].AssetID != 88 {
		t.Fatal(q, err)
	}
}

func TestErrors(t *testing.T) {
	for status, class := range map[int]provider.ErrorClass{400: provider.ClassTerminal, 409: provider.ClassSubmitUnknown, 429: provider.ClassTerminal, 503: provider.ClassSubmitUnknown, 0: provider.ClassSubmitUnknown} {
		c := relay(func(uint64, *http.Request) (*http.Response, error) {
			if status == 0 {
				return nil, errors.New("SECRET")
			}
			r := response("application/json", `{"error":{"message":"SECRET","code":"SECRET"}}`)
			r.StatusCode = status
			return r, nil
		})
		_, err := appgateway.New(c, nil, nil).Submit(t.Context(), snapshot("text"), input())
		if err == nil || provider.ClassOf(err) != class || strings.Contains(err.Error()+provider.CodeOf(err)+provider.UpstreamOf(err), "SECRET") {
			t.Fatal(status, err)
		}
	}
}

func TestRejectUnsafe(t *testing.T) {
	e := appgateway.New(relay(func(uint64, *http.Request) (*http.Response, error) { t.Fatal("不应转发"); return nil, nil }), store{t: t}, nil)
	s := snapshot("video")
	task := provider.TaskRef{ID: 11, ProviderTaskID: "../bad"}
	if _, err := e.Query(t.Context(), s, task); err == nil {
		t.Fatal("未拒绝非法路径")
	}
	task.ProviderTaskID = "ok"
	s.Channel.Settings = nil
	if _, err := e.Query(t.Context(), s, task); err == nil {
		t.Fatal("未拒绝缺失身份")
	}
	in := input()
	in.Input["images"] = []uint64{8}
	if _, err := e.Submit(t.Context(), s, in); err == nil {
		t.Fatal("未拒绝无权限图片")
	}
	if _, err := e.Download(t.Context(), s, "http://127.0.0.1/private?key=SECRET"); provider.CodeOf(err) != provider.CodeSSRFBlocked || strings.Contains(err.Error(), "SECRET") {
		t.Fatal(err)
	}
	if !errors.Is(e.Cancel(t.Context(), s, task), provider.ErrCancelUnsupported) {
		t.Fatal("不支持取消")
	}
}
