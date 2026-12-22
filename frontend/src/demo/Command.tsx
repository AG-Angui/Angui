import { useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  FileText,
  Flag,
  LayoutDashboard,
  MapPin,
  Minus,
  Plus,
  Radio,
  Search,
  Users,
  X,
} from "lucide-react";
import "./Command.css";

const tabs = [
  { label: "行动总览", icon: LayoutDashboard },
  { label: "线索核查", icon: Search },
  { label: "队伍与任务", icon: Users },
  { label: "案件资料", icon: FileText },
];
const locations = [
  ["青溪公园东门", "家属确认老人最后出现的位置。", "09:20", "家属"],
  [
    "青溪路公交站",
    "站台附近发现一位穿深蓝外套的老人，正往北步行。",
    "11:16",
    "陈晓",
  ],
  [
    "滨河步道北口",
    "沿河商户反映，有相似衣着的老人经过步道入口。",
    "10:58",
    "王珂",
  ],
  [
    "竹园小区南门",
    "保安在门口见到灰白短发老人，身形与描述相近。",
    "10:37",
    "林安",
  ],
];
const teams = ["一组 · 6 人", "二组 · 4 人", "三组 · 5 人", "机动组 · 3 人"];
const initialTasks = [
  "排查青溪公园各出口",
  "走访滨河步道沿街商户",
  "核对竹园小区门岗记录",
  "",
];
const pins = [
  [49, 51],
  [64, 32],
  [32, 70],
  [28, 33],
];

function SurveyMap({ open }: { open: (index: number) => void }) {
  const [zoom, setZoom] = useState(1);
  return (
    <div className="agc-map">
      <div className="agc-land" style={{ transform: "scale(" + zoom + ")" }}>
        <svg
          viewBox="0 0 800 450"
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="agc-buildings"
              width="122"
              height="91"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-12)"
            >
              <rect width="122" height="91" fill="light-dark(#ebeeeb, #172b33)" />
              <path
                d="M0 91V0H122M61 0V91M0 43H61M61 63H122"
                stroke="light-dark(white, #4a666c)"
                strokeWidth="6"
                fill="none"
              />
              <path
                fill="light-dark(#dde3e0, #263d44)"
                d="M10 9h17v24H10zM32 9h21v10H32zM32 24h21v9H32zM12 50h40v10H12zM15 66h37v13H15zM70 9h43v15H70zM70 30h15v24H70zM90 30h20v24H90zM70 70h42v11H70z"
              />
            </pattern>
            <path
              id="agc-roads"
              d="M-20 174L830 -7M-10 310L815 135M-10 425L830 250M77 -20L185 475M292 -10L393 470M477 -10L580 470M660 -10L760 470M-20 25Q218 93 259 196T540 460"
            />
          </defs>
          <rect width="800" height="450" fill="url(#agc-buildings)" />
          <path
            d="M0 310Q140 285 235 359T520 370T820 326V470H0Z"
            fill="light-dark(#c5e2c9, #28453e)"
          />
          <path
            d="M0 347Q129 317 215 386T520 399T820 363"
            fill="none"
            stroke="light-dark(#a0d6e8, #24495f)"
            strokeWidth="49"
          />
          <use
            href="#agc-roads"
            stroke="light-dark(#d8dcd5, #1c323c)"
            strokeWidth="14"
            fill="none"
          />
          <use href="#agc-roads" stroke="light-dark(white, #4a666c)" strokeWidth="11" fill="none" />
          <path
            d="M-10 310L815 135M477 -10L580 470"
            stroke="light-dark(#ffe1a6, #826f49)"
            strokeWidth="7"
          />
          <g transform="rotate(-12 387 184)">
            <rect
              x="333"
              y="105"
              width="143"
              height="108"
              rx="11"
              fill="light-dark(#bbdec1, #355347)"
            />
            <path
              d="M334 142Q380 209 478 136M409 105V215"
              stroke="light-dark(white, #4a666c)"
              strokeWidth="3"
              fill="none"
            />
            <path d="M350 147Q345 111 376 123T390 171T350 147" fill="light-dark(#9dcfe0, #305b70)" />
          </g>
          <path
            d="M130 146L490 69L543 282L273 340L167 295Z"
            fill="#008f781c"
            stroke="light-dark(#008774, #71d8c0)"
            strokeWidth="2.5"
            strokeDasharray="7 5"
          />
          <path
            d="M490 69L668 32L719 246L543 282Z"
            fill="#ef8c181a"
            stroke="light-dark(#d98b31, #ffc38e)"
            strokeWidth="2.5"
            strokeDasharray="7 5"
          />
          <ellipse
            cx="392"
            cy="230"
            rx="48"
            ry="48"
            stroke="light-dark(#a64526, #f49a7d)"
            strokeOpacity=".36"
            fill="#fa652321"
          />
        </svg>
        {[
          "青溪公园",
          "竹园小区",
          "滨 河 路",
          "青溪路",
          "实验小学",
          "星湖广场",
          "青 溪 河",
        ].map((name, i) => (
          <span
            key={name}
            className="agc-label"
            style={{
              left: [51, 23, 49, 65, 79, 12, 72][i] + "%",
              top: [36, 20, 66, 48, 34, 55, 85][i] + "%",
            }}
          >
            {name}
          </span>
        ))}
        {pins.map(([x, y], i) => (
          <button
            key={x}
            className="agc-pin"
            data-origin={i === 0}
            style={{ left: x + "%", top: y + "%" }}
            aria-label={locations[i][0]}
            title={locations[i][0]}
            onClick={() => open(i)}
          >
            <span>
              {i === 0 ? <Flag size={16} fill="light-dark(white, #4a666c)" /> : <b>{i}</b>}
            </span>
          </button>
        ))}
      </div>
      <div className="agc-zoom">
        <button
          disabled={zoom >= 1.4}
          aria-label="放大"
          onClick={() => setZoom(zoom + 0.2)}
        >
          <Plus size={18} />
        </button>
        <button
          disabled={zoom <= 1}
          aria-label="缩小"
          onClick={() => setZoom(zoom - 0.2)}
        >
          <Minus size={18} />
        </button>
      </div>
      <small>示意地图</small>
    </div>
  );
}

export default function Command() {
  const [tab, setTab] = useState(0);
  const [selected, setSelected] = useState(1);
  const [status, setStatus] = useState([
    "已确认",
    "待核查",
    "待核查",
    "待核查",
  ]);
  const [tasks, setTasks] = useState(initialTasks);
  const [team, setTeam] = useState(3);
  const [assign, setAssign] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const pending = status.filter((s) => s === "待核查").length;
  const open = (index: number) => {
    setSelected(index);
    setAssign(false);
    modal.current?.showModal();
  };
  function dispatch(index: number) {
    setTeam(index);
    setAssign(true);
    modal.current?.showModal();
  }
  function resolve(outcome: string) {
    setStatus(status.map((value, i) => (i === selected ? outcome : value)));
    modal.current?.close();
  }
  const clues = (
    <section className="agc-panel">
      <h2>
        现场线索 <small>{pending} 条待核查</small>
      </h2>
      {locations.map(
        ([title, detail, time, source], i) =>
          i > 0 && (
            <button key={title} className="agc-row" onClick={() => open(i)}>
              <span className="agc-number" data-done={status[i] !== "待核查"}>
                {i}
              </span>
              <span>
                <strong>{title}</strong>
                <span>
                  {time}　{source} 上报 · {status[i]}
                </span>
                {tab === 1 && <span>{detail}</span>}
              </span>
              <ChevronRight size={17} />
            </button>
          ),
      )}
      {tab === 0 && (
        <button className="agc-link" onClick={() => setTab(1)}>
          进入线索核查 <ArrowRight size={16} />
        </button>
      )}
    </section>
  );
  return (
    <main className="agc">
      <div className="agc-top">
        <div>
          <div className="agc-id">
            <Radio size={16} /> 搜寻中 <span>AG-2026-0618　·　演示案件</span>
          </div>
          <h1>陈奶奶走失搜寻行动</h1>
          <div className="agc-meta">
            <span>
              <MapPin size={16} />
              青溪公园东门
            </span>
            <span>
              <Clock3 size={16} />
              06 月 18 日 09:20 走失
            </span>
            <span>
              <Users size={16} />4 组 · 18 人
            </span>
          </div>
        </div>
        <button
          className="agc-primary"
          onClick={() => dispatch(Math.max(0, tasks.indexOf("")))}
        >
          <Plus size={18} />
          分派任务
        </button>
      </div>
      <nav aria-label="案件模块">
        {tabs.map(({ icon: Icon, label }, i) => (
          <button
            key={label}
            aria-pressed={tab === i}
            onClick={() => setTab(i)}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>
      {tab === 0 && (
        <div className="agc-grid">
          <section className="agc-panel">
            <h2>
              搜寻地图{" "}
              <span className="agc-legend">
                <i />
                走失地点
                <i />
                线索
                <i />
                搜寻区域
              </span>
            </h2>
            <SurveyMap open={open} />
          </section>
          {clues}
        </div>
      )}
      {tab === 1 && clues}
      {(tab === 0 || tab === 2) && (
        <section className="agc-panel">
          <h2>
            队伍与任务{" "}
            {tab === 0 && (
              <button className="agc-link" onClick={() => setTab(2)}>
                管理任务 <ArrowRight size={16} />
              </button>
            )}
          </h2>
          <div className={tab === 0 ? "agc-teams" : ""}>
            {teams.map((label, i) => (
              <button
                className="agc-row"
                key={label}
                onClick={() => dispatch(i)}
              >
                <span>
                  <strong>{label}</strong>
                  <span>{tasks[i] || "待分派"}</span>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        </section>
      )}
      {tab === 3 && (
        <section className="agc-panel">
          <h2>走失人员资料</h2>
          <dl>
            {[
              ["人员", "陈奶奶 · 女 · 76 岁"],
              ["外貌特征", "约 158 厘米，灰白短发，佩戴银框眼镜"],
              ["衣着", "深蓝外套、黑色长裤、白色运动鞋"],
              ["最后出现", "6 月 18 日 09:20，青溪公园东门"],
              ["常去地点", "青溪公园、竹园小区"],
            ].map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <dialog ref={modal} aria-label={assign ? "分派任务" : "地点详情"}>
        <button
          className="agc-close"
          aria-label="关闭"
          onClick={() => modal.current?.close()}
        >
          <X size={19} />
        </button>
        {assign ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const task = String(
                new FormData(e.currentTarget).get("task"),
              ).trim();
              if (!task) return;
              setTasks(tasks.map((value, i) => (team === i ? task : value)));
              setTab(2);
              modal.current?.close();
            }}
          >
            <h2>分派任务</h2>
            <label>
              执行队伍
              <select
                value={team}
                onChange={(e) => setTeam(Number(e.target.value))}
              >
                {teams.map((name, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              当前任务
              <input
                key={team}
                name="task"
                defaultValue={tasks[team]}
                required
                pattern=".*\S.*"
                maxLength={60}
                placeholder="请输入搜寻地点与行动要求"
              />
            </label>
            <button className="agc-primary">
              <Check size={17} />
              确认分派
            </button>
          </form>
        ) : (
          <>
            <h2>{locations[selected][0]}</h2>
            <small>
              {locations[selected][2]}　{locations[selected][3]} ·{" "}
              {status[selected]}
            </small>
            <p>{locations[selected][1]}</p>
            {selected !== 0 && (
              <div className="agc-actions">
                <button onClick={() => resolve("已排除")}>排除线索</button>
                <button
                  className="agc-primary"
                  onClick={() => resolve("已确认")}
                >
                  确认线索
                </button>
              </div>
            )}
          </>
        )}
      </dialog>
    </main>
  );
}
