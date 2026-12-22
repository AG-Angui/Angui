import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  HeartHandshake,
  MapPinned,
  PhoneCall,
  RadioTower,
  X,
} from "lucide-react";
import { useRef, useSyncExternalStore, type ComponentProps, type ComponentType } from "react";
import { getResolvedColorScheme, subscribeColorScheme } from "../colorScheme";
import { Link } from "react-router";
import darkScene from "./angui-home-scene-dark.svg";
import scene from "./angui-home-scene.svg";
import "./HomeContent.css";

const services = [
  {
    id: "family",
    Icon: HeartHandshake,
    title: "家属报案",
    copy: "登记走失信息，补充线索，查看搜寻进展。",
  },
  {
    id: "volunteer",
    Icon: MapPinned,
    title: "志愿者任务",
    copy: "查看分配的搜寻区域，反馈现场线索。",
  },
  {
    id: "command",
    Icon: RadioTower,
    title: "指挥工作台",
    copy: "在地图上核实线索、划分区域、调度队员。",
  },
] as const;

const guide = [
  [
    "先拨打 110 报警",
    "说明老人的年龄、健康状况和最后出现的时间、地点。无需等待 24 小时。",
  ],
  [
    "准备近照和外貌特征",
    "尽量选择近期正面照，记下当天穿着、随身物品和容易辨认的特征。",
  ],
  [
    "回忆熟悉的路线",
    "记录老人常去的地方、过去的住址和可能搭乘的公交线路，提供给搜救人员。",
  ],
];

type Service = (typeof services)[number]["id"];
export type HomeContentLinkProps = { to: string } & Omit<
  ComponentProps<"a">,
  "href"
>;

export function HomeContent({
  links,
  ServiceLink = Link,
}: {
  links: Record<Service, string>;
  ServiceLink?: ComponentType<HomeContentLinkProps>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scheme = useSyncExternalStore(subscribeColorScheme, getResolvedColorScheme);

  return (
    <div className="ag-home">
      <section className="ag-home-hero">
        <div className="ag-home-inner">
          <div className="ag-home-message">
            <p className="ag-home-eyebrow">老人走失协同搜救平台</p>
            <h1>
              一起寻找，
              <br />
              陪家人<span>平安回家</span>
            </h1>
            <p className="ag-home-summary">
              安归连接家属、志愿者和搜救队，让每一条线索都能及时传到搜寻一线。
            </p>
            <div className="ag-home-actions">
              <ServiceLink to={links.family}>
                发起寻人求助 <ArrowRight size={20} />
              </ServiceLink>
              <button type="button" onClick={() => dialog.current?.showModal()}>
                <BookOpen size={19} /> 报案指南
              </button>
            </div>
            <p className="ag-home-emergency">
              <PhoneCall size={16} /> 家人走失，请先拨打{" "}
              <a href="tel:110">110 报警</a>
            </p>
          </div>
          <img
            className="ag-home-scene"
            src={scheme === "dark" ? darkScene : scene}
            width="640"
            height="420"
            alt="女儿陪着老人沿公园小路回家"
          />
        </div>
      </section>
      <section
        id="services"
        className="ag-home-inner ag-home-services"
        aria-labelledby="service-title"
      >
        <h2 id="service-title">服务入口</h2>
        <div className="ag-home-links">
          {services.map(({ id, Icon, title, copy }) => (
            <ServiceLink key={id} to={links[id]}>
              <span className="ag-home-icon">
                <Icon size={28} strokeWidth={1.8} />
              </span>
              <div>
                <h3>{title}</h3>
                <p>{copy}</p>
              </div>
              <ArrowUpRight size={20} />
            </ServiceLink>
          ))}
        </div>
      </section>
      <dialog ref={dialog} aria-labelledby="ag-guide-title">
        <form method="dialog">
          <h2 id="ag-guide-title">家人走失后，先做这三件事</h2>
          <button aria-label="关闭指南">
            <X />
          </button>
        </form>
        <ol>
          {guide.map(([title, copy]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
        <ServiceLink to={links.family} onClick={() => dialog.current?.close()}>
          发起寻人求助 <ArrowRight size={18} />
        </ServiceLink>
      </dialog>
    </div>
  );
}
