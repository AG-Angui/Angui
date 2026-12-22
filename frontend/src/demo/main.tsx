import { ColorSchemeSelect } from "../components/ColorSchemeSelect";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowUpRight, MapPinHouse } from "lucide-react";
import { initializeColorScheme } from "../colorScheme";
import "../index.css";
import "./demo.css";
import Home from "./Home";
import Family from "./Family";
import Command from "./Command";
import Volunteer from "./Volunteer";

const sections = [
  ["home", "首页", Home],
  ["family", "家属报案", Family],
  ["volunteer", "志愿者任务", Volunteer],
  ["command", "指挥工作台", Command],
] as const;

function Demo() {
  const [hash, setHash] = useState(location.hash);
  const [id, title, Page] =
    sections.find(([key]) => hash === "#" + key) ?? sections[0];
  useEffect(() => {
    const navigate = () => setHash(location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  useEffect(() => {
    document.title = title + " · 安归演示";
    window.scrollTo(0, 0);
  }, [title]);
  return (
    <>
      <header className="demo-bar">
        <div className="demo-inner">
          <a className="demo-brand" href="#home">
            <MapPinHouse size={34} strokeWidth={2.25} />
            安归<small>演示版</small>
          </a>
          <nav aria-label="演示导航">
            {sections.map(([key, name]) => (
              <a
                key={key}
                href={"#" + key}
                aria-current={id === key ? "page" : undefined}
              >
                {name}
              </a>
            ))}
          </nav>
          <div className="color-scheme-actions">
            <ColorSchemeSelect />
            <a href="/login" className="demo-login">
              登录平台 <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
      </header>
      <main>
        <Page />
      </main>
    </>
  );
}
const stopWatchingColorScheme = initializeColorScheme();
import.meta.hot?.dispose(stopWatchingColorScheme);
createRoot(document.getElementById("root")!).render(<Demo />);
