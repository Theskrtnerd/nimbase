import { useNavigate } from "react-router";
import { ConnectDialog } from "../components/connect-dialog";
import Skills from "./skills";

export default function Connect() {
  const navigate = useNavigate();
  return (
    <>
      <Skills />
      <ConnectDialog onClose={() => navigate("/preview/skills")} />
    </>
  );
}
