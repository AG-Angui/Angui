import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CircleCheckBig,
  Pencil,
  PhoneCall,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import "./Family.css";
import { LocationConfirmationPicker } from "../components/LocationConfirmationPicker";
import type { ConfirmedIntakeProfile } from "../api/intake";

const steps = [
  ["基本信息", "称呼、外貌与近期照片"],
  ["走失经过", "最后出现的时间与地点"],
  ["健康与习惯", "照护需求与常去地点"],
  ["报警与联系", "报警情况与家属电话"],
  ["核对提交", "确认本次求助信息"],
];
const example = {
  name: "陈奶奶",
  age: "76",
  gender: "女",
  traits: "约 158 厘米，灰白短发，佩戴银框眼镜。",
  time: "6 月 18 日 09:20",
  clothes: "深蓝外套、黑色长裤、白色运动鞋。",
  health: "有轻度记忆障碍，听力稍弱。",
  habits: "喜欢沿河散步，常去青溪公园、竹园小区。",
  police: "已报警",
  phone: "138****0000",
};

export function Portrait() {
  return (
    <svg viewBox="0 0 140 148" aria-label="示例头像" role="img">
      <rect width="140" height="148" fill="#cde4db" />
      <path fill="#274661" d="M12 148Q20 107 70 107T128 148" />
      <path fill="#f9c49c" d="M57 91h26v22q-13 23-26 0Z" />
      <path fill="#fdfaf0" d="M55 105l15 16-13 9-13-20m41-5-15 16 13 9 13-20" />
      <path fill="#b1b8b6" d="M68 19q55 0 44 67-29 22-84 0Q13 20 68 19" />
      <ellipse fill="#ffcfaa" cx="70" cy="68" rx="35" ry="40" />
      <path
        fill="#fffdf3"
        d="M28 74Q13 19 63 16q57-3 49 53Q87 64 75 37 61 57 28 74Z"
      />
      <g fill="none" stroke="#767f85" strokeWidth="2">
        <circle cx="53" cy="72" r="13" />
        <circle cx="87" cy="72" r="13" />
        <path d="M66 71h8m-12 20q8 7 16 0" />
      </g>
      <g fill="#594d40">
        <circle cx="54" cy="72" r="2.5" />
        <circle cx="86" cy="72" r="2.5" />
      </g>
    </svg>
  );
}

export default function Family() {
  const [step, setStep] = useState(0);
  const [data, setData] = useState(example);
  const [point, setPoint] =
    useState<ConfirmedIntakeProfile["last_seen_point"]>(null);
  const [editingPlace, setEditingPlace] = useState(true);
  const [file, setFile] = useState<File>();
  const [photo, setPhoto] = useState("");
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPhoto(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function move(next: number) {
    setStep(next);
    window.scrollTo(0, 0);
  }
  function field(key: keyof typeof data, label: string, multiline = false) {
    const props = {
      value: data[key],
      required: true,
      maxLength: multiline ? 300 : 64,
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => setData({ ...data, [key]: event.target.value }),
    };
    return (
      <label className="fd-field">
        {label}
        {multiline ? (
          <textarea rows={3} {...props} />
        ) : (
          <input
            {...props}
            type={key === "phone" ? "tel" : "text"}
            pattern={key === "age" ? "[0-9]{1,3}" : ".*\\S.*"}
          />
        )}
      </label>
    );
  }
  function options(key: "gender" | "police", title: string, choices: string[]) {
    return (
      <fieldset className="fd-options">
        <legend>{title}</legend>
        <div>
          {choices.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={data[key] === choice}
              onClick={() => setData({ ...data, [key]: choice })}
            >
              {choice}
              {data[key] === choice && <Check size={16} />}
            </button>
          ))}
        </div>
      </fieldset>
    );
  }
  const summary = [
    [data.name, data.gender, data.age + " 岁", data.traits],
    [data.time, point?.name, data.clothes],
    [data.health, data.habits],
    [data.police, data.phone],
  ];
  if (step === steps.length)
    return (
      <section className="fd-root fd-finish">
        <CircleCheckBig size={54} />
        <h1>已完成模拟报案</h1>
        <p>本次体验没有提交任何信息。如有人走失，请立即拨打 110 报警。</p>
        <button
          className="fd-primary"
          onClick={() => {
            setPoint(null);
            setEditingPlace(true);
            setData(example);
            setFile(undefined);
            setPhoto("");
            move(0);
          }}
        >
          <RotateCcw size={18} />
          重新体验
        </button>
      </section>
    );
  return (
    <section className="fd-root">
      <header className="fd-top">
        <h1>家属报案</h1>
        <span>
          <ShieldCheck size={17} />
          示例数据，仅供体验
        </span>
      </header>
      <div className="fd-layout">
        <aside>
          <nav className="fd-card fd-steps" aria-label="报案步骤">
            {steps.map(([label, detail], index) => (
              <button
                type="button"
                key={label}
                disabled={index > step}
                aria-current={index === step ? "step" : undefined}
                onClick={() => move(index)}
              >
                <b>{index < step ? <Check size={17} /> : index + 1}</b>
                <span>
                  {label}
                  <small>{detail}</small>
                </span>
              </button>
            ))}
          </nav>
          <div className="fd-alert">
            <PhoneCall size={20} />
            <div>
              <strong>请优先拨打 110 报警</strong>
              <p>
                发现老人走失即可报警，无需等待 24 小时。平台求助无法代替报警。
              </p>
            </div>
          </div>
        </aside>
        <form
          className="fd-card fd-form"
          onSubmit={(e) => {
            e.preventDefault();
            move(step + 1);
          }}
        >
          <div className="fd-heading" aria-live="polite">
            <h2>{steps[step][0]}</h2>
            <span>第 {step + 1} 步 / 共 5 步</span>
          </div>
          <div className="fd-body" key={step}>
            {step === 0 && (
              <>
                <div className="fd-person">
                  <label className="fd-photo">
                    {photo ? <img src={photo} alt="本地预览" /> : <Portrait />}
                    <span>
                      <Camera size={16} />
                      更换照片
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => setFile(e.target.files?.[0] ?? file)}
                    />
                  </label>
                  <div className="fd-identity">
                    <div className="fd-pair">
                      {field("name", "姓名或称呼")}
                      {field("age", "年龄（岁）")}
                    </div>
                    {options("gender", "性别", ["男", "女", "不确定"])}
                  </div>
                </div>
                {field("traits", "外貌特征", true)}
                <p className="fd-tip">
                  可填写身高、发型、明显的痣或疤痕等，方便搜寻人员辨认。
                </p>
              </>
            )}
            {step === 1 && (
              <>
                {field("time", "最后出现时间")}
                <section className="fd-map" aria-label="最后出现地点">
                  <strong>最后出现地点</strong>
                  {point && (
                    <p role="status">
                      <Check size={16} /> 已确认 · {point.name}
                    </p>
                  )}
                  {editingPlace ? (
                    <>
                      <small>
                        搜索地标或打开地图，点击老人最后出现的位置，再确认选点。
                      </small>
                      <LocationConfirmationPicker
                        mapStart={
                          point ?? { longitude: 116.39747, latitude: 39.90882 }
                        }
                        onConfirm={({ address, longitude, latitude }) => {
                          setPoint({
                            name: address,
                            longitude,
                            latitude,
                            coordinate_system: "gcj02",
                          });
                          setEditingPlace(false);
                        }}
                        onClear={() => setEditingPlace(true)}
                      />
                      {point && (
                        <button
                          type="button"
                          onClick={() => setEditingPlace(false)}
                        >
                          取消修改
                        </button>
                      )}
                    </>
                  ) : (
                    <button type="button" onClick={() => setEditingPlace(true)}>
                      重新选点
                    </button>
                  )}
                </section>
                {field("clothes", "当时衣着与随身物品", true)}
              </>
            )}
            {step === 2 && (
              <>
                {field("health", "身体状况与照护注意事项", true)}
                {field("habits", "行为习惯、出行方式与常去地点", true)}
              </>
            )}
            {step === 3 && (
              <>
                {options("police", "是否已向警方报案？", [
                  "已报警",
                  "未报警",
                  "不确定",
                ])}
                {field("phone", "家属联系电话")}
                <p className="fd-tip">当前为演示模式，请勿填写真实个人信息。</p>
              </>
            )}
            {step === 4 &&
              summary.map((items, index) => (
                <div className="fd-review" key={index}>
                  <div>
                    <strong>{steps[index][0]}</strong>
                    <p>{items.join(" · ")}</p>
                  </div>
                  <button type="button" onClick={() => move(index)}>
                    <Pencil size={15} />
                    修改
                  </button>
                </div>
              ))}
          </div>
          <div className="fd-actions">
            {step > 0 && (
              <button type="button" onClick={() => move(step - 1)}>
                <ArrowLeft size={17} />
                上一步
              </button>
            )}
            <button
              className="fd-primary"
              type="submit"
              disabled={step === 1 && (editingPlace || !point)}
            >
              {step === 4 ? "模拟提交" : "下一步"}
              <ArrowRight size={18} />
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
