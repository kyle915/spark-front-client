import { useEffect, useState } from "react";
import { Controller } from "react-hook-form";
import type { Control, UseFormSetValue } from "react-hook-form";
import type { SparkFormData } from "../schema/schema";

import InteractiveMap from "@/shared/InteractiveMap";
import { dotPinSvg } from "@/shared/map/markerIcons";
import { STATUS_COLOR } from "@/shared/map/sparkMapTokens";
import { SvgMarker } from "@/shared/map/SvgMarker";

// Fallback to Times Square, NY
const FALLBACK_POSITION: [number, number] = [40.758, -73.9855];

const defaultMarkerSvg = dotPinSvg(STATUS_COLOR.scheduled, 18);

interface Props {
  control: Control<SparkFormData>;
  setValue: UseFormSetValue<SparkFormData>;
  nameLat: keyof SparkFormData;
  nameLng: keyof SparkFormData;
  label?: string;
  height?: string;
}

export default function FormLocationPicker({
  control,
  nameLat,
  nameLng,
  label = "Select location",
  height = "h-56 sm:h-64 md:h-[320px]",
  setValue,
}: Props) {
  const [initialPosition, setInitialPosition] =
    useState<[number, number]>(FALLBACK_POSITION);

  // Detect real user location
  useEffect(() => {
    if (!navigator.geolocation) {
      setValue(nameLat, FALLBACK_POSITION[0]);
      setValue(nameLng, FALLBACK_POSITION[1]);
      setInitialPosition(FALLBACK_POSITION);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        setValue(nameLat, lat);
        setValue(nameLng, lng);
        setInitialPosition([lat, lng]);
      },
      () => {
        setValue(nameLat, FALLBACK_POSITION[0]);
        setValue(nameLng, FALLBACK_POSITION[1]);
        setInitialPosition(FALLBACK_POSITION);
      },
    );
  }, [nameLat, nameLng, setValue]);

  return (
    <div className="space-y-3 w-full">
      <p className="font-semibold">{label}</p>

      <Controller
        name={nameLat}
        control={control}
        render={({ field: latField }) => (
          <Controller
            name={nameLng}
            control={control}
            render={({ field: lngField, fieldState: { error } }) => {
              const lat = parseFloat(String(latField.value ?? ""));
              const lng = parseFloat(String(lngField.value ?? ""));

              const center: [number, number] =
                !isNaN(lat) && !isNaN(lng) ? [lat, lng] : initialPosition;

              const handleClick = (nextLat: number, nextLng: number) => {
                latField.onChange(nextLat);
                lngField.onChange(nextLng);
                setInitialPosition([nextLat, nextLng]);
              };

              return (
                <>
                  <InteractiveMap
                    center={center}
                    zoom={14}
                    height={height}
                    onMapClick={handleClick}
                  >
                    <SvgMarker
                      position={{ lat: center[0], lng: center[1] }}
                      svg={defaultMarkerSvg}
                      size={18}
                      draggable
                      onDragEnd={(pos) => handleClick(pos.lat, pos.lng)}
                    />
                  </InteractiveMap>

                  {error && (
                    <p className="text-xs text-error mt-1">{error.message}</p>
                  )}
                </>
              );
            }}
          />
        )}
      />

      <p className="text-xs opacity-60">
        Click on the map to set the location.
      </p>
    </div>
  );
}
