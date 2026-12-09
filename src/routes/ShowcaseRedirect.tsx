import { useEffect } from "react";

/** Hard browser navigation from SPA `/welcome` to static `/showcase/`. */
export default function ShowcaseRedirect() {
  useEffect(() => {
    window.location.replace("/showcase/");
  }, []);
  return null;
}
