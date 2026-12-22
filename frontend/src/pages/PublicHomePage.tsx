import { ColorSchemeSelect } from "../components/ColorSchemeSelect";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router";
import brandMark from "../../../assets/brand/angui-mark.svg";
import { HomeContent } from "../components/HomeContent";
import { workspaceLoginPath } from "../workspaceLogin";
import "./PublicHomePage.css";

const serviceLinks = {
  family: workspaceLoginPath("/family/intake", "family"),
  volunteer: workspaceLoginPath("/volunteer", "volunteer"),
  command: workspaceLoginPath("/command", "commander"),
};

export function PublicHomePage() {
  return (
    <div className="public-home">
      <header className="public-header">
        <div className="ag-home-inner public-header-inner">
          <Link to="/" className="public-brand" aria-label="安归首页">
            <img src={brandMark} width={36} height={36} alt="" />
            <span>安归</span>
          </Link>
          <nav aria-label="主要导航">
            <Link to={serviceLinks.family}>家属报案</Link>
            <Link to={serviceLinks.volunteer}>志愿者任务</Link>
            <Link to={serviceLinks.command}>指挥工作台</Link>
          </nav>
          <div className="color-scheme-actions">
            <ColorSchemeSelect />
            <Link to="/login" className="public-login">
              登录平台 <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>
      <main>
        <HomeContent links={serviceLinks} />
      </main>
      <footer className="ag-home-inner public-footer">
        <span>安归 · 老人走失协同搜救平台</span>
        <Link to="/access-request">申请访问</Link>
      </footer>
    </div>
  );
}
