import { useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../auth/useAuth";
import { FamilyIntakeForm } from "./FamilyIntakeForm";

export function FamilyIntakePage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [searchParams] = useSearchParams();
  const resumeSessionId = searchParams.get("session_id") ?? undefined;

  return (
    <FamilyIntakeForm
      key={`${token}:${resumeSessionId ?? "new"}`}
      initialSessionId={resumeSessionId}
      onCancel={() => navigate("/family")}
      onConfirmed={async (caseId) => {
        navigate(`/family/cases/${encodeURIComponent(caseId)}`, {
          replace: true,
        });
      }}
    />
  );
}
