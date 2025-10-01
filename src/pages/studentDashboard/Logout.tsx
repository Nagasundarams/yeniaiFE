import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

export default function LogoutPage() {
  const navigate = useNavigate();

  useEffect(() => {
    // clear frontend-stored auth values and redirect
    localStorage.removeItem("lastAddedStudent");
    localStorage.removeItem("userName");
    localStorage.removeItem("collegeId");
    localStorage.removeItem("studentId");
    localStorage.removeItem("userRole");
    localStorage.removeItem("collegeName");
    navigate("/", { replace: true });
  }, [navigate]);

  return null; // nothing to render; immediate redirect
}
