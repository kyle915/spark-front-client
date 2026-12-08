import React, { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Printer } from "lucide-react";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { directThumbUrl, handleThumbError } from "@/utils/thumb";

interface PhotoAlbumPayload {
  brandName: string;
  title: string;
  subtitle?: string;
  photoCount: number;
  photos: Array<{
    id: string;
    url: string;
    category?: string;
    caption?: string;
    store?: string;
    market?: string;
    eventDate?: string;
  }>;
}

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

export const PublicPhotoAlbum: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PhotoAlbumPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setError("Missing photo album token.");
      setLoading(false);
      return;
    }
    const base = apiOrigin();
    fetch(`${base}/api/public/photo-album/${encodeURIComponent(token)}`, {
      credentials: "omit",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("This photo album link has expired or is invalid.");
        return (await res.json()) as PhotoAlbumPayload;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (active) setError(e.message || "Could not load photo album.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <main className="min-h-screen p-6 sm:p-10 max-w-6xl mx-auto">
        <div className="spark-card p-8 text-sm" style={{ color: "var(--spark-text-meta)" }}>
          Loading curated photo album…
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="min-h-screen p-6 sm:p-10 max-w-3xl mx-auto">
        <div className="spark-card p-8 space-y-2">
          <h1 className="display text-xl font-bold">Photo Album Unavailable</h1>
          <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
            {error || "This link may have expired."}
          </p>
        </div>
      </main>
    );
  }

  const lightboxItems: PhotoLightboxItem[] = (data.photos ?? []).map((p) => ({
    url: p.url,
    thumb: directThumbUrl(p.url, 400) || p.url,
    name: p.store || p.category || "Field photo",
    caption: [p.store, p.market, p.eventDate, p.caption].filter(Boolean).join(" · "),
  }));

  return (
    <main className="min-h-screen p-5 sm:p-10 max-w-6xl mx-auto space-y-6">
      <header className="spark-card p-6 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="label-mini" style={{ color: "var(--spark-text-meta)" }}>
            {data.brandName} · Curated Field Album · {data.photoCount} photo
            {data.photoCount === 1 ? "" : "s"}
          </p>
          <h1 className="display text-2xl sm:text-3xl font-bold m-0">{data.title}</h1>
          {data.subtitle ? (
            <p className="text-sm m-0" style={{ color: "var(--spark-text-secondary)" }}>
              {data.subtitle}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer print:hidden"
        >
          <Printer size={13.5} aria-hidden="true" />
          <span>Print / Save PDF</span>
        </button>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.photos.map((p, idx) => (
          <article
            key={p.id || `${p.url}-${idx}`}
            className="spark-card overflow-hidden flex flex-col"
          >
            <button
              type="button"
              onClick={() => setLightboxIdx(idx)}
              className="block w-full text-left cursor-zoom-in"
              style={{ background: "var(--spark-surface-2)" }}
            >
              <img
                src={directThumbUrl(p.url, 800)}
                onError={(e) => handleThumbError(e.currentTarget, p.url, 800)}
                alt={p.caption || p.store || "Field photo"}
                loading="lazy"
                className="w-full aspect-[4/3] object-cover block"
              />
            </button>
            <div className="p-3 space-y-0.5 text-xs">
              <p className="font-semibold m-0">{p.store || p.category || "Verified door"}</p>
              <p className="m-0 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                {[p.market, p.eventDate, p.category].filter(Boolean).join(" · ")}
              </p>
              {p.caption ? (
                <p className="m-0 pt-1 leading-snug" style={{ color: "var(--spark-text-secondary)" }}>
                  {p.caption}
                </p>
              ) : null}
            </div>
          </article>
        ))}
      </section>

      {lightboxIdx !== null && lightboxItems[lightboxIdx] ? (
        <PhotoLightbox
          photos={lightboxItems}
          index={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onStep={setLightboxIdx}
        />
      ) : null}
    </main>
  );
};

export default PublicPhotoAlbum;
