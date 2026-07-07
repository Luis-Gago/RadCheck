import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AppRoutes } from "../../../core/routing/AppRoutes";
import { Tutorial } from "../../tutorial";

export function Home() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    const iss = searchParams.get("iss");
    const launch = searchParams.get("launch");

    // Some EHR sandboxes invoke the root URL and append SMART params.
    // Forward those launches to the SMART login route automatically.
    if (iss && launch) {
      navigate(
        `${AppRoutes.SmartLogin}?${new URLSearchParams({ iss, launch }).toString()}`,
        { replace: true }
      );
    }
  }, [navigate, searchParams]);

  return <Tutorial />;
}
