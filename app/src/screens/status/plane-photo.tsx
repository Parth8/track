import { Out } from "@/components/app/bits";

/** A plane's photo, credited to its photographer as Planespotters asks, linking to it. */
export function PlanePhoto({ photo, reg }: { photo?: any; reg: string }) {
  if (!/^https:\/\//.test(photo?.src || "")) return null;
  const link = /^https:\/\/([\w-]+\.)?planespotters\.net\//.test(photo.link || "") ? photo.link : "https://www.planespotters.net/";
  return (
    <figure className="mb-4">
      <img src={photo.src} alt={`${reg}, photographed`} loading="lazy" referrerPolicy="no-referrer" className="aspect-3/2 w-full rounded-2xl object-cover" />
      <figcaption className="mt-1.5 text-xs text-muted-foreground">Photo: <Out href={link}>{photo.by || "Planespotters"} / Planespotters.net</Out></figcaption>
    </figure>
  );
}
