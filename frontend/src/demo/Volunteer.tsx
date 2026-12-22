import { useRef, useState } from "react";
import {
  Check,
  CircleCheckBig,
  Clock3,
  Flag,
  MapPin,
  Radio,
  Send,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Portrait } from "./Family";
import "./Volunteer.css";

const points = [
  ["青溪公园东门", "确认集合位置，与队友分组。"],
  ["滨河步道北口", "询问入口附近商户，记录目击时间。"],
  ["青溪路沿街商铺", "沿步道向东走访，向组长反馈结果。"],
];

export default function Volunteer() {
  const [checked, setChecked] = useState([true, true, false]);
  const [finished, setFinished] = useState(false);
  const [reports, setReports] = useState([
    {
      place: "滨河步道北口",
      detail: "沿河商户反映，有相似衣着的老人经过步道入口。",
      time: "10:58",
    },
  ]);
  const dialog = useRef<HTMLDialogElement>(null);
  const done = checked.filter(Boolean).length;
  return (
    <section className="avd">
      <header>
        <div>
          <p>
            <Radio size={16} />
            志愿者 · 王珂 <span>AG-2026-0618　演示任务</span>
          </p>
          <h1>我的任务</h1>
        </div>
        <button
          className="avd-primary"
          onClick={() => dialog.current?.showModal()}
        >
          <Send size={17} />
          上报线索
        </button>
      </header>
      <div className="avd-grid">
        <section className="avd-card avd-task">
          <div className="avd-banner">
            <strong>
              <Flag size={16} />
              {finished ? "已完成" : "执行中"}
            </strong>
            <h2>走访滨河步道沿街商户</h2>
            <div>
              <span>
                <Users size={16} />
                二组 · 4 人
              </span>
              <span>
                <Clock3 size={16} />6 月 18 日 10:30 出发
              </span>
            </div>
          </div>
          <div className="avd-title">
            <h3>排查清单</h3>
            <strong>
              {done} / {points.length} 已完成
            </strong>
          </div>
          <div className="avd-track">
            {checked.map((ok, i) => (
              <i key={i} data-done={ok} />
            ))}
          </div>
          {points.map(([title, detail], i) => (
            <button
              key={title}
              disabled={finished}
              className="avd-point"
              aria-pressed={checked[i]}
              onClick={() =>
                setChecked(
                  checked.map((value, j) => (j === i ? !value : value)),
                )
              }
            >
              <span>{checked[i] && <Check size={16} />}</span>
              <div>
                <b>{title}</b>
                <p>{detail}</p>
              </div>
            </button>
          ))}
          <footer>
            <p role="status">
              {finished
                ? "已模拟完成，等待下一次分派。"
                : done === points.length
                  ? "全部地点已排查，可结束任务。"
                  : "排查后请勾选对应地点。"}
            </p>
            <button
              disabled={done !== points.length}
              onClick={() => setFinished(!finished)}
            >
              <CircleCheckBig size={17} />
              {finished ? "继续排查" : "完成任务"}
            </button>
          </footer>
        </section>
        <aside>
          <section className="avd-card">
            <h3>搜寻对象</h3>
            <div className="avd-person">
              <Portrait />
              <div>
                <b>陈奶奶 · 76 岁</b>
                <p>
                  约 158
                  厘米，灰白短发，佩戴银框眼镜。深蓝外套、黑色长裤、白色运动鞋。
                </p>
              </div>
            </div>
            <div className="avd-origin">
              <MapPin size={16} />
              09:20 最后出现于青溪公园东门
            </div>
          </section>
          <section className="avd-card" aria-live="polite">
            <h3>
              我的上报记录 <span>{reports.length} 条</span>
            </h3>
            {reports.map(({ place, detail, time }, i) => (
              <div className="avd-report" key={i}>
                <b>{place}</b>
                <span>{time} · 待核查</span>
                <p>{detail}</p>
              </div>
            ))}
          </section>
          <div className="avd-notice">
            <ShieldCheck size={21} />
            <div>
              <b>行动安全提醒</b>
              <p>请结伴走访，远离临水区域。遇到紧急情况，先报警并联系组长。</p>
            </div>
          </div>
        </aside>
      </div>
      <dialog ref={dialog} aria-label="上报线索">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const detail = String(data.get("detail")).trim();
            if (!detail) return;
            setReports([
              { place: String(data.get("place")), detail, time: "刚刚" },
              ...reports,
            ]);
            e.currentTarget.reset();
            dialog.current?.close();
            document
              .querySelector(".avd-report")
              ?.scrollIntoView({ block: "center" });
          }}
        >
          <h2>
            上报线索
            <button
              type="button"
              aria-label="关闭"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </h2>
          <label>
            发现地点
            <select
              name="place"
              defaultValue={points[checked.indexOf(false)]?.[0] ?? points[2][0]}
            >
              {points.map(([title]) => (
                <option key={title}>{title}</option>
              ))}
            </select>
          </label>
          <label>
            线索描述
            <textarea
              name="detail"
              rows={4}
              maxLength={300}
              required
              placeholder="请记录目击时间、人物特征和移动方向。"
            />
          </label>
          <p>演示记录仅在本页显示，请勿填写真实个人信息。</p>
          <button className="avd-primary">
            <Send size={17} />
            模拟上报
          </button>
        </form>
      </dialog>
    </section>
  );
}
