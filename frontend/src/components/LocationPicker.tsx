import { useEffect, useRef, useState } from "react";
import { Loader2, MapPin, Search } from "lucide-react";
import { DAR_ES_SALAAM, PIN_ICON, getCurrentPosition, loadGoogleMaps } from "@/lib/googleMaps";

export type LatLng = { lat: number; lng: number };

type Place = { label: string; point: LatLng };

/**
 * Google map with a draggable pin. It finds the device's location by itself
 * when it opens; the customer can also search a place by name, tap the map or
 * drag the pin to fine-tune it.
 */
export function LocationPicker({
  value,
  onChange,
  searchPlaceholder = "Search a place, street or area...",
  locatingLabel = "Finding your location...",
  className = "h-56",
}: {
  value: LatLng | null;
  onChange: (point: LatLng) => void;
  searchPlaceholder?: string;
  locatingLabel?: string;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  // The text we put in the box after a pick: don't search it again.
  const pickedRef = useRef("");
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [mapError, setMapError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Build the map once; it starts at the current value or Dar es Salaam.
  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps()
      .then(() => {
        if (cancelled || !ref.current || mapRef.current) return;
        const center = value ?? DAR_ES_SALAAM;
        const map = new google.maps.Map(ref.current, {
          center,
          zoom: value ? 16 : 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          gestureHandling: "greedy",
          clickableIcons: false,
        });
        mapRef.current = map;
        const marker = new google.maps.Marker({
          map,
          position: center,
          visible: !!value,
          draggable: true,
          icon: {
            url: PIN_ICON,
            scaledSize: new google.maps.Size(36, 36),
            anchor: new google.maps.Point(18, 34),
          },
        });
        markerRef.current = marker;
        marker.addListener("dragend", () => {
          const p = marker.getPosition();
          if (p) onChangeRef.current({ lat: p.lat(), lng: p.lng() });
        });
        map.addListener("click", (e: google.maps.MapMouseEvent) => {
          if (!e.latLng) return;
          marker.setPosition(e.latLng);
          marker.setVisible(true);
          onChangeRef.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
        });
      })
      .catch((e: unknown) => {
        if (!cancelled) setMapError(e instanceof Error ? e.message : "Could not load the map.");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow value changes made outside the map (e.g. GPS).
  useEffect(() => {
    if (!value || !markerRef.current || !mapRef.current) return;
    const current = markerRef.current.getPosition();
    if (current && current.lat() === value.lat && current.lng() === value.lng) return;
    markerRef.current.setPosition(value);
    markerRef.current.setVisible(true);
    mapRef.current.panTo(value);
    mapRef.current.setZoom(Math.max(mapRef.current.getZoom() ?? 16, 16));
  }, [value]);

  // Find the customer's location automatically when the map opens.
  useEffect(() => {
    if (value) return;
    let cancelled = false;
    setLocating(true);
    getCurrentPosition()
      .then((pos) => {
        if (!cancelled)
          onChangeRef.current({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const denied = (e as GeolocationPositionError)?.code === 1;
        setMapError(
          denied
            ? "Location access is blocked. Search your place above, or tap the map to place the pin."
            : "Could not find your location. Search your place above, or tap the map.",
        );
      })
      .finally(() => !cancelled && setLocating(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Search places by name (Tanzania first) as the customer types.
  useEffect(() => {
    const term = query.trim();
    if (term.length < 3 || term === pickedRef.current) {
      setPlaces([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        // Buildings, businesses and areas by name (Google Places via our server).
        const response = await fetch(`/api/places/search/?q=${encodeURIComponent(term)}`);
        const data = response.ok ? await response.json() : { places: [] };
        let found: Place[] = (data.places || []).map(
          (p: { name: string; address: string; lat: number; lng: number }) => ({
            label:
              p.name && !p.address.startsWith(p.name)
                ? `${p.name}, ${p.address}`
                : p.address || p.name,
            point: { lat: p.lat, lng: p.lng },
          }),
        );
        // Fall back to plain address lookup.
        if (!found.length) {
          await loadGoogleMaps();
          const { results } = await new google.maps.Geocoder().geocode({
            address: term,
            region: "tz",
            componentRestrictions: { country: "TZ" },
          });
          found = results.slice(0, 5).map((r) => ({
            label: r.formatted_address,
            point: { lat: r.geometry.location.lat(), lng: r.geometry.location.lng() },
          }));
        }
        if (cancelled) return;
        setPlaces(found);
      } catch {
        if (!cancelled) setPlaces([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const choosePlace = (place: Place) => {
    pickedRef.current = place.label.trim();
    setQuery(place.label);
    setPlaces([]);
    setMapError(null);
    onChangeRef.current(place.point);
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={searchPlaceholder}
          className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-10 text-sm font-semibold text-navy outline-none focus:border-primary"
        />
        {searching && (
          <Loader2 className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-primary" />
        )}
        {places.length > 0 && (
          <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            {places.map((place) => (
              <button
                key={place.label}
                type="button"
                onClick={() => choosePlace(place)}
                className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm hover:bg-orange-50"
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                <span className="text-slate-700">{place.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        className={`relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${className}`}
      >
        <div ref={ref} className="absolute inset-0" />
        {locating && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-white/30 backdrop-blur-[3px]">
            <div className="relative grid size-28 place-items-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-primary/30" />
              <span className="absolute inset-4 animate-ping rounded-full bg-primary/40 [animation-delay:400ms]" />
              <span className="absolute inset-9 rounded-full bg-primary/20" />
              <MapPin className="relative size-10 animate-bounce fill-primary text-white drop-shadow-lg" />
            </div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-xs font-black text-navy shadow-lg">
              <Loader2 className="size-4 animate-spin text-primary" />
              {locatingLabel}
            </span>
          </div>
        )}
      </div>
      {mapError && <p className="text-[11px] font-semibold text-red-600">{mapError}</p>}
      {value && (
        <p className="flex items-center gap-1 font-mono text-[11px] text-slate-500">
          <MapPin className="size-3 text-primary" />
          {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
        </p>
      )}
    </div>
  );
}
