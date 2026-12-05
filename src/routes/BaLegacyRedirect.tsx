import { Navigate, useParams } from "react-router";

export default function BaLegacyRedirect() {
  const { uuid } = useParams<{ uuid: string }>();
  return (
    <Navigate
      to={uuid ? `/talent?ba=${encodeURIComponent(uuid)}` : "/talent"}
      replace
    />
  );
}
