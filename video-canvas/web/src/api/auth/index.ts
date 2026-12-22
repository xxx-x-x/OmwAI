import service from "@/utils/requests/service";

/** 登录请求参数 */
export interface LoginRequest {
  /** 单次人机验证令牌 */
  turnstile?: string;
  /** 登录账号 */
  username: string;
  /** 登录密码 */
  password: string;
}

/** 登录响应 */
export interface LoginResponse {
  /** 登录令牌（JWT） */
  token: string;
  /** 令牌过期时间戳 */
  expire_at: number;
  /** 账号角色：user / admin / super_admin */
  role: string;
}

/** 登录页注册相关的公开配置 */
export interface AuthConfig {
  /** 是否开放注册；为 false 时登录页不显示注册入口 */
  register_enabled: boolean;
  /** 网关模式不提供本地找回密码 */
  gateway?: boolean;
  /** 网关是否允许密码登录 */
  password_login_enabled?: boolean;
  /** 开启人机验证时的公开站点密钥 */
  turnstile_site_key?: string;
  /** 注册是否需要邮箱验证码 */
  email_verify_required: boolean;
}

/** 注册请求参数 */
export interface RegisterRequest {
  /** 用户名 */
  username: string;
  /** 网关未启用邮箱验证时省略 */
  email?: string;
  /** 单次人机验证令牌 */
  turnstile?: string;
  /** 密码 */
  password: string;
  /** 邮箱验证码；email_verify_required 为 false 时可省略 */
  code?: string;
}

/** 注册后需要重新验证时不返回登录令牌 */
export type RegisterResponse = LoginResponse | { registered: true };

/** 密码验证通过，仍需二步验证 */
export interface LoginChallenge {
  /** 一次性挑战 ID */
  challenge_id: string;
  /** 支持的验证方式 */
  methods: string[];
}

/**
 * 用户登录
 * @param data 登录账号和密码
 * @returns 登录会话或二步验证挑战
 */
export const login = (data: LoginRequest) =>
  service.post<LoginResponse | LoginChallenge>("/auth/login", data);

/**
 * 提交二步验证码
 * @param data 登录挑战、验证方式和验证码
 * @returns 登录会话
 */
export const verifyLogin = (data: { challenge_id: string; method: "2fa"; code: string }) =>
  service.post<LoginResponse>("/auth/login/verify", data);

/** 用一次性授权码和本标签页的 PKCE verifier 换取本地会话。 */
export const gatewayLogin = (data: { code: string; verifier: string }, signal: AbortSignal) =>
  service.post<LoginResponse>("/auth/gateway", data, { signal, silent: true });

/**
 * 注册页配置：决定是否显示注册入口、是否需要验证码
 * @returns 注册开关与是否需要邮箱验证码
 */
export const getAuthConfig = () => service.get<AuthConfig>("/auth/config");

/**
 * 发送注册验证码（同邮箱 60 秒内限一次）
 * @param data 接收验证码的邮箱与可选人机验证令牌
 * @param gateway 使用网关专用注册路由
 */
export const sendRegisterCode = (data: { email: string; turnstile?: string }, gateway = false) =>
  service.post<null>(gateway ? "/auth/gateway/register/code" : "/auth/register/code", data);

/**
 * 注册新账号
 * @param data 用户名、邮箱、密码与验证码
 * @param gateway 使用网关专用注册路由
 * @returns 登录会话或需要重新登录的注册成功标记
 */
export const register = (data: RegisterRequest, gateway = false) =>
  service.post<RegisterResponse>(gateway ? "/auth/gateway/register" : "/auth/register", data);

/**
 * 发送找回密码验证码（同邮箱 60 秒内限一次）
 * @param data 接收验证码的邮箱
 */
export const sendForgotPasswordCode = (data: { email: string }) =>
  service.post<null>("/auth/forgot-password/code", data);

/**
 * 用邮箱验证码设置新密码；成功后不返回 token，前端回登录页用新密码登录
 * @param data 邮箱、验证码与新密码
 */
export const resetPasswordByEmail = (data: { email: string; code: string; password: string }) =>
  service.post<null>("/auth/forgot-password/reset", data);
