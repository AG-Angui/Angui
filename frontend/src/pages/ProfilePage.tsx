import { Button, Input, Spinner } from "@heroui/react";
import {
  BookOpen,
  Building2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  LogOut,
  Pencil,
  Save,
  Settings2,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { getMyProfile, updateMyProfile } from "../api/auth";
import type { UpdateUserProfilePayload, UserProfile } from "../api/auth";
import { ApiClientError } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { ErrorState, LoadingState } from "../components/ContentState";
import { workspaceAccess, workspaceIdentity } from "../workspaceNavigation";
import "./ProfilePage.css";

const desktopQuery = "(min-width: 1024px)";
const subscribeDesktop = (notify: () => void) => {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const desktopSnapshot = () => window.matchMedia(desktopQuery).matches;
const serverSnapshot = () => true;

function profileError(cause: unknown) {
  if (cause instanceof ApiClientError) {
    if (cause.status === 401) return "登录状态已失效，请重新登录。";
    if (cause.status === 403) return "当前账号无权访问个人资料。";
    if (cause.status === 409)
      return "资料已被其他操作更新。请取消编辑并重新加载，再核对后保存。";
  }
  return "暂时无法完成操作，请检查网络后重试。";
}

export function ProfilePage() {
  const { token, user } = useAuth();
  const [revision, setRevision] = useState(0);
  if (!token || !user) return <ErrorState message="请登录后查看个人资料。" />;
  // A session/identity change remounts all loaded data and unsaved drafts synchronously.
  return (
    <ProfileSession
      key={JSON.stringify([token, user.id, revision])}
      token={token}
      onReload={() => setRevision((value) => value + 1)}
    />
  );
}

function ProfileSession({
  token,
  onReload,
}: {
  token: string;
  onReload: () => void;
}) {
  const [result, setResult] = useState<{
    profile?: UserProfile;
    error?: string;
  } | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    const request = ++generation.current;
    void getMyProfile(token).then(
      (profile) => {
        if (generation.current === request) setResult({ profile });
      },
      (cause: unknown) => {
        if (generation.current === request)
          setResult({ error: profileError(cause) });
      },
    );
    return () => {
      generation.current += 1;
    };
  }, [token]);
  if (!result) return <LoadingState label="正在加载个人资料" />;
  if (!result.profile)
    return (
      <ErrorState
        message={result.error || "个人资料不可用"}
        onRetry={onReload}
      />
    );
  return (
    <ProfileSettings
      initialProfile={result.profile}
      token={token}
      onReload={onReload}
    />
  );
}

type EditGroup = "basic" | "preferences";
type FieldErrors = { displayName?: string; avatarReference?: string };

function ProfileSettings({
  initialProfile,
  token,
  onReload,
}: {
  initialProfile: UserProfile;
  token: string;
  onReload: () => void;
}) {
  const { refreshUser, logout, isLoggingOut, user } = useAuth();
  const [profile, setProfile] = useState(initialProfile);
  const [editing, setEditing] = useState<EditGroup | null>(null);
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [avatarReference, setAvatarReference] = useState(
    profile.avatar_reference ?? "",
  );
  const [preferences, setPreferences] = useState(profile.preferences);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{
    group: EditGroup;
    text: string;
  } | null>(null);
  const [refreshWarning, setRefreshWarning] = useState("");
  const [confirmLogout, setConfirmLogout] = useState(false);
  const lock = useRef(false);
  const active = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const localeInput = useRef<HTMLSelectElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  const basicEdit = useRef<HTMLButtonElement>(null);
  const preferencesEdit = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const logoutTrigger = useRef<HTMLButtonElement>(null);
  const logoutCancel = useRef<HTMLButtonElement>(null);
  const wasConfirmingLogout = useRef(false);
  const access = workspaceAccess(user);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (editing === "basic") nameInput.current?.focus();
    else if (editing === "preferences") localeInput.current?.focus();
  }, [editing]);
  useEffect(() => {
    if (!editing && !saving) returnFocus.current?.focus();
  }, [editing, saving]);
  useEffect(() => {
    if (confirmLogout) logoutCancel.current?.focus();
    else if (wasConfirmingLogout.current) logoutTrigger.current?.focus();
    wasConfirmingLogout.current = confirmLogout;
  }, [confirmLogout]);

  const startEdit = (group: EditGroup) => {
    setDisplayName(profile.display_name);
    setAvatarReference(profile.avatar_reference ?? "");
    setPreferences(profile.preferences);
    setErrors({});
    setError("");
    setNotice(null);
    returnFocus.current =
      group === "basic" ? basicEdit.current : preferencesEdit.current;
    setEditing(group);
  };
  const save = async (group: EditGroup) => {
    if (lock.current || editing !== group) return;
    const nextErrors: FieldErrors = {};
    if (group === "basic") {
      const nameLength = Array.from(displayName.trim()).length;
      if (!nameLength || nameLength > 120)
        nextErrors.displayName = "显示名称需为 1–120 个字符，不能只包含空格。";
      const avatarCharacters = Array.from(avatarReference.trim());
      const hasControl = avatarCharacters.some((character) => {
        const code = character.codePointAt(0)!;
        return code < 32 || (code >= 127 && code <= 159);
      });
      if (avatarCharacters.length > 500 || hasControl)
        nextErrors.avatarReference =
          "头像引用最多 500 个可打印字符，不能包含控制字符。";
    }
    setErrors(nextErrors);
    setError("");
    if (Object.keys(nextErrors).length) {
      (nextErrors.displayName ? nameInput : avatarInput).current?.focus();
      return;
    }
    lock.current = true;
    setSaving(true);
    setNotice(null);
    setRefreshWarning("");
    const payload: UpdateUserProfilePayload =
      group === "basic"
        ? {
            display_name: displayName.trim(),
            avatar_reference: avatarReference.trim(),
          }
        : { preferences };
    try {
      const next = await updateMyProfile(token, payload);
      if (!active.current) return;
      setProfile(next);
      setEditing(null);
      setNotice({
        group,
        text: group === "basic" ? "个人资料已保存。" : "偏好设置已保存。",
      });
      if (group === "basic") {
        try {
          await refreshUser();
        } catch {
          if (active.current)
            setRefreshWarning(
              "资料已保存，但导航中的身份信息暂未同步；可重新加载页面同步。",
            );
        }
      }
    } catch (cause) {
      if (!active.current) return;
      const detail =
        cause instanceof ApiClientError && cause.status === 400
          ? cause.detail
          : "";
      if (detail?.startsWith("display_name")) {
        setErrors({ displayName: "显示名称需为 1–120 个字符。" });
        nameInput.current?.focus();
      } else if (detail?.startsWith("avatar_reference")) {
        setErrors({ avatarReference: "头像引用最多 500 个可打印字符。" });
        avatarInput.current?.focus();
      } else {
        setError(profileError(cause));
        requestAnimationFrame(() => {
          if (active.current) errorMessage.current?.focus();
        });
      }
    } finally {
      lock.current = false;
      if (active.current) setSaving(false);
    }
  };
  const editAction = (group: EditGroup) => (
    <Button
      ref={group === "basic" ? basicEdit : preferencesEdit}
      variant="secondary"
      isDisabled={editing !== null || saving}
      onPress={() => startEdit(group)}
    >
      <Pencil size={16} aria-hidden="true" />
      {group === "basic" ? "编辑基本资料" : "编辑偏好"}
    </Button>
  );
  const formActions = (group: EditGroup) => (
    <>
      {error && (
        <p
          ref={errorMessage}
          tabIndex={-1}
          className="profile-error"
          role="alert"
        >
          {error} 输入已保留。
        </p>
      )}
      <div className="profile-actions">
        <Button
          type="button"
          variant="secondary"
          isDisabled={saving}
          onPress={() => {
            setEditing(null);
            setError("");
            setErrors({});
          }}
        >
          取消编辑
        </Button>
        <Button type="submit" isDisabled={saving}>
          {saving ? (
            <Spinner size="sm" />
          ) : (
            <Save size={16} aria-hidden="true" />
          )}
          {saving ? "正在保存" : group === "basic" ? "保存资料" : "保存偏好"}
        </Button>
      </div>
    </>
  );

  return (
    <div className="profile-page">
      <header className="profile-page-heading">
        <p className="profile-eyebrow">我的账户</p>
        <h1>个人资料</h1>
        <p>管理个人信息与使用偏好，查看当前账号的身份与访问范围。</p>
      </header>
      <div className="profile-layout">
        <aside className="profile-sidebar" aria-label="本人身份摘要">
          <section
            className="profile-identity profile-panel"
            aria-labelledby="profile-name"
          >
            <div
              className="profile-avatar"
              role="img"
              aria-label="默认人物头像"
            >
              <UserRound size={40} strokeWidth={1.5} aria-hidden="true" />
            </div>
            <h2 id="profile-name">{profile.display_name}</h2>
            <p className="profile-role">{workspaceIdentity(profile)}</p>
            <dl className="profile-identity-facts">
              <div>
                <dt>所属团队</dt>
                <dd>{profile.team_name || "未提供团队信息"}</dd>
              </div>
              <div>
                <dt>账号状态</dt>
                <dd>接口未提供状态信息</dd>
              </div>
            </dl>
            <p className="profile-help">
              {profile.avatar_reference
                ? "已保存头像引用；当前尚未接入图片展示。"
                : "尚未设置可展示的头像，使用默认占位。"}
            </p>
          </section>
          <p className="profile-sidebar-note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>仅展示本人资料。账号身份不代表具体案件的参与权限。</span>
          </p>
        </aside>
        <div className="profile-settings">
          <ProfileGroup
            title="基本资料"
            description="显示名称、邮箱与头像引用"
            icon={<UserRound size={21} />}
          >
            <div className="profile-section-toolbar">
              <p>显示名称可编辑；邮箱为只读信息。</p>
              {editAction("basic")}
            </div>
            {editing === "basic" ? (
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  void save("basic");
                }}
              >
                <div className="profile-fields">
                  <div className="profile-field">
                    <label htmlFor="profile-display-name">显示名称</label>
                    <Input
                      id="profile-display-name"
                      ref={nameInput}
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      required
                      readOnly={saving}
                      aria-invalid={Boolean(errors.displayName)}
                      aria-describedby={
                        errors.displayName
                          ? "profile-name-error"
                          : "profile-name-help"
                      }
                      fullWidth
                    />
                    {errors.displayName ? (
                      <p
                        id="profile-name-error"
                        className="profile-error"
                        role="alert"
                      >
                        {errors.displayName}
                      </p>
                    ) : (
                      <p id="profile-name-help" className="profile-help">
                        去除首尾空格后为 1–120 个字符。
                      </p>
                    )}
                  </div>
                  <ReadField
                    label="账号邮箱"
                    value={profile.email}
                    hint="邮箱不可在此修改。"
                  />
                  <div className="profile-field profile-full">
                    <label htmlFor="profile-avatar-reference">头像引用</label>
                    <Input
                      id="profile-avatar-reference"
                      ref={avatarInput}
                      value={avatarReference}
                      onChange={(event) =>
                        setAvatarReference(event.target.value)
                      }
                      readOnly={saving}
                      aria-invalid={Boolean(errors.avatarReference)}
                      aria-describedby={`profile-avatar-help${errors.avatarReference ? " profile-avatar-error" : ""}`}
                      fullWidth
                    />
                    <p id="profile-avatar-help" className="profile-help">
                      仅保存已有头像引用，非图片上传或网址预览。留空可清除；最多
                      500 个字符。
                    </p>
                    {errors.avatarReference && (
                      <p
                        id="profile-avatar-error"
                        className="profile-error"
                        role="alert"
                      >
                        {errors.avatarReference}
                      </p>
                    )}
                  </div>
                </div>
                {formActions("basic")}
              </form>
            ) : (
              <div className="profile-fields">
                <ReadField label="显示名称" value={profile.display_name} />
                <ReadField label="账号邮箱" value={profile.email} />
                <ReadField
                  className="profile-full"
                  label="头像引用"
                  value={profile.avatar_reference || "未设置"}
                  hint="当前仅保存引用，暂不支持上传或图片展示。"
                />
              </div>
            )}
            {notice?.group === "basic" && (
              <p className="profile-notice" role="status">
                {notice.text}
              </p>
            )}
            {refreshWarning && (
              <p className="profile-help" role="status">
                {refreshWarning}
              </p>
            )}
          </ProfileGroup>
          <ProfileGroup
            title="组织与身份信息"
            description="当前团队、账号类型与访问身份"
            icon={<Building2 size={21} />}
          >
            <p className="profile-section-description">
              以下为服务端资料，仅供查看；不能通过修改个人资料改变权限。
            </p>
            <div className="profile-fields">
              <ReadField
                label="所属团队"
                value={profile.team_name || "未提供团队信息"}
              />
              <ReadField
                label="账号类型"
                value={
                  profile.account_type === "member" ? "成员账号" : "学习账号"
                }
              />
              <ReadField
                className="profile-full"
                label="当前身份"
                value={workspaceIdentity(profile)}
                hint="具体案件访问仍以案件成员关系与授权为准。"
              />
            </div>
          </ProfileGroup>
          <ProfileGroup
            title="账号安全"
            description="账号信息与当前会话管理"
            icon={<ShieldCheck size={21} />}
          >
            <ReadField label="登录邮箱" value={profile.email} />
            <p className="profile-section-description">
              当前未接入个人改密、设备管理或双重验证。如需处理账号访问问题，请联系管理员。
            </p>
            {confirmLogout ? (
              <div
                className="profile-logout-confirm"
                role="group"
                aria-label="确认退出登录"
              >
                <p>确定退出当前登录？尚未保存的修改将丢失。</p>
                <div className="profile-actions">
                  <Button
                    ref={logoutCancel}
                    variant="secondary"
                    onPress={() => setConfirmLogout(false)}
                  >
                    暂不退出
                  </Button>
                  <Button
                    isDisabled={isLoggingOut}
                    onPress={() => void logout()}
                  >
                    {isLoggingOut ? "正在退出…" : "确认退出"}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                ref={logoutTrigger}
                variant="secondary"
                isDisabled={saving}
                onPress={() => setConfirmLogout(true)}
              >
                <LogOut size={17} aria-hidden="true" />
                退出登录
              </Button>
            )}
          </ProfileGroup>
          <ProfileGroup
            title="偏好与相关设置"
            description="语言与动画偏好，按组独立保存"
            icon={<Settings2 size={21} />}
          >
            <div className="profile-section-toolbar">
              <p>这些偏好已支持保存，尚未全站应用。</p>
              {editAction("preferences")}
            </div>
            {editing === "preferences" ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void save("preferences");
                }}
              >
                <div className="profile-fields">
                  <div className="profile-field">
                    <label htmlFor="profile-locale">界面语言</label>
                    <select
                      ref={localeInput}
                      id="profile-locale"
                      value={preferences.locale}
                      disabled={saving}
                      onChange={(event) =>
                        setPreferences((current) => ({
                          ...current,
                          locale: event.target.value as "zh-CN" | "en-US",
                        }))
                      }
                    >
                      <option value="zh-CN">简体中文</option>
                      <option value="en-US">英语（美国）</option>
                    </select>
                  </div>
                  <label className="profile-checkbox">
                    <input
                      type="checkbox"
                      checked={preferences.reduced_motion}
                      disabled={saving}
                      onChange={(event) =>
                        setPreferences((current) => ({
                          ...current,
                          reduced_motion: event.target.checked,
                        }))
                      }
                    />
                    <span>减少界面动画</span>
                  </label>
                </div>
                <p className="profile-help">
                  保存不会立即切换全站语言或动画。当前动画仍遵循设备的“减少动态效果”设置。
                </p>
                {formActions("preferences")}
              </form>
            ) : (
              <div className="profile-fields">
                <ReadField
                  label="界面语言偏好"
                  value={
                    profile.preferences.locale === "zh-CN"
                      ? "简体中文"
                      : "英语（美国）"
                  }
                />
                <ReadField
                  label="减少界面动画偏好"
                  value={profile.preferences.reduced_motion ? "开启" : "关闭"}
                />
              </div>
            )}
            {notice?.group === "preferences" && (
              <p className="profile-notice" role="status">
                {notice.text}
              </p>
            )}
          </ProfileGroup>
          {(access.learning || access.volunteer) && (
            <section
              className="profile-related"
              aria-labelledby="profile-related-title"
            >
              <h2 id="profile-related-title">与我相关</h2>
              <p className="profile-help">
                进入已有工作区查看本人记录，不在此汇总救援业务数据。
              </p>
              <div className="profile-related-links">
                {access.learning && (
                  <Link className="profile-setting-link" to="/learning">
                    <span className="profile-icon">
                      <BookOpen size={21} aria-hidden="true" />
                    </span>
                    <span>
                      <strong>学习中心</strong>
                      <small>查看学习资料、本人练习与复盘记录</small>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </Link>
                )}
                {access.volunteer && (
                  <Link className="profile-setting-link" to="/volunteer">
                    <span className="profile-icon">
                      <ClipboardList size={21} aria-hidden="true" />
                    </span>
                    <span>
                      <strong>我的任务</strong>
                      <small>前往志愿者工作区查看本人任务与处理结果</small>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </Link>
                )}
              </div>
            </section>
          )}
          <div className="profile-reload">
            <p className="profile-help">
              资料有变化？取消编辑后可重新读取服务端资料。
            </p>
            <Button
              variant="secondary"
              isDisabled={editing !== null || saving}
              onPress={onReload}
            >
              重新加载资料
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileGroup({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const desktop = useSyncExternalStore(
    subscribeDesktop,
    desktopSnapshot,
    serverSnapshot,
  );
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const open = desktop || expanded;
  return (
    <section
      className="profile-panel profile-group"
      aria-labelledby={`${id}-title`}
    >
      {desktop ? (
        <header className="profile-group-heading">
          <span className="profile-icon" aria-hidden="true">
            {icon}
          </span>
          <div>
            <h2 id={`${id}-title`}>{title}</h2>
            <p>{description}</p>
          </div>
        </header>
      ) : (
        <h2 id={`${id}-title`}>
          <button
            type="button"
            className="profile-group-toggle"
            aria-expanded={open}
            aria-controls={`${id}-body`}
            onClick={() => setExpanded((value) => !value)}
          >
            <span className="profile-icon" aria-hidden="true">
              {icon}
            </span>
            <span>
              <strong>{title}</strong>
              <small>{description}</small>
            </span>
            <ChevronDown
              className={open ? "is-expanded" : ""}
              size={18}
              aria-hidden="true"
            />
          </button>
        </h2>
      )}
      <div
        id={`${id}-body`}
        className="profile-group-body"
        hidden={!open}
        onFocusCapture={() => setExpanded(true)}
      >
        {children}
      </div>
    </section>
  );
}

function ReadField({
  label,
  value,
  hint,
  className = "",
}: {
  label: string;
  value: string;
  hint?: string;
  className?: string;
}) {
  return (
    <dl className={`profile-read-field ${className}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {hint && <dd className="profile-help">{hint}</dd>}
    </dl>
  );
}
