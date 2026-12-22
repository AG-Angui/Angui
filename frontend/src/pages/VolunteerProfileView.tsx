import { Link } from "react-router";
import {
  UserRound,
  ChevronRight,
  ClipboardList,
  BookOpen,
  Settings,
  HelpCircle,
  LogOut,
} from "lucide-react";
import type { UserProfile } from "../api/auth";

export function VolunteerProfileCard({
  profile,
  fallbackName,
  error,
  onHistory,
  onHelp,
  onLogout,
  isLoggingOut,
}: {
  profile: UserProfile | null;
  fallbackName: string;
  error: string;
  onHistory: () => void;
  onHelp: () => void;
  onLogout: () => void;
  isLoggingOut: boolean;
}) {
  return (
    <div className="volunteer-profile">
      <section className="volunteer-profile-card">
        <span className="volunteer-profile-avatar">
          <UserRound size={32} aria-hidden="true" />
        </span>
        <div>
          <h2>{profile?.display_name ?? fallbackName}</h2>
          <p>{profile?.team_name || "组织信息未提供"}</p>
          <span>志愿者 · 仅访问已授权任务与案件</span>
        </div>
      </section>
      {error && <p role="alert">个人资料暂不可用：{error}</p>}
      <section className="volunteer-profile-group" aria-label="个人相关功能">
        <Link to="/profile">
          <span>
            <UserRound size={20} />
          </span>
          <div>
            <strong>我的资料</strong>
            <small>个人信息与偏好设置</small>
          </div>
          <ChevronRight size={18} />
        </Link>
        <button type="button" onClick={onHistory}>
          <span>
            <ClipboardList size={20} />
          </span>
          <div>
            <strong>本人任务记录</strong>
            <small>查看已完成与已取消任务</small>
          </div>
          <ChevronRight size={18} />
        </button>
        <Link to="/learning">
          <span>
            <BookOpen size={20} />
          </span>
          <div>
            <strong>学习中心</strong>
            <small>手册、案例与理论练习</small>
          </div>
          <ChevronRight size={18} />
        </Link>
      </section>
      <section className="volunteer-profile-group" aria-label="设置与帮助">
        <Link to="/profile">
          <span>
            <Settings size={20} />
          </span>
          <div>
            <strong>账号设置</strong>
            <small>现有账号与偏好管理</small>
          </div>
          <ChevronRight size={18} />
        </Link>
        <button type="button" onClick={onHelp}>
          <span>
            <HelpCircle size={20} />
          </span>
          <div>
            <strong>帮助信息</strong>
            <small>使用边界与安全说明</small>
          </div>
          <ChevronRight size={18} />
        </button>
        <button type="button" disabled={isLoggingOut} onClick={onLogout}>
          <span>
            <LogOut size={20} />
          </span>
          <div>
            <strong>{isLoggingOut ? "正在退出…" : "退出登录"}</strong>
            <small>结束当前会话</small>
          </div>
          <ChevronRight size={18} />
        </button>
      </section>
    </div>
  );
}
