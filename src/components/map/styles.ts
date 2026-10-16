/* Quiet, monochrome basemaps so markers and routes carry the meaning. */
const base = (c: {
  land: string;
  water: string;
  road: string;
  roadStroke: string;
  arterial: string;
  highway: string;
  label: string;
  labelStroke: string;
  park: string;
  poi: string;
}) => [
  { elementType: "geometry", stylers: [{ color: c.land }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { elementType: "labels.text.fill", stylers: [{ color: c.label }] },
  { elementType: "labels.text.stroke", stylers: [{ color: c.labelStroke }] },
  { featureType: "administrative", elementType: "geometry", stylers: [{ visibility: "off" }] },
  { featureType: "administrative.neighborhood", elementType: "labels.text.fill", stylers: [{ color: c.label }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", stylers: [{ visibility: "on" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: c.park }] },
  { featureType: "poi.park", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry.fill", stylers: [{ color: c.road }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: c.roadStroke }] },
  { featureType: "road.arterial", elementType: "geometry.fill", stylers: [{ color: c.arterial }] },
  { featureType: "road.highway", elementType: "geometry.fill", stylers: [{ color: c.highway }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: c.roadStroke }] },
  { featureType: "road.local", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: c.water }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: c.poi }] },
];

export const lightStyle = base({
  land: "#eef0f2",
  water: "#d4dbe3",
  road: "#ffffff",
  roadStroke: "#e1e4e8",
  arterial: "#fbfbfc",
  highway: "#f6f7f2",
  label: "#7a818b",
  labelStroke: "#f4f5f6",
  park: "#e3ead9",
  poi: "#9aa3ad",
});

export const darkStyle = base({
  land: "#111317",
  water: "#0a0c0f",
  road: "#1d2026",
  roadStroke: "#15171b",
  arterial: "#22252c",
  highway: "#2a2e26",
  label: "#6b717b",
  labelStroke: "#0e1013",
  park: "#141a14",
  poi: "#3d434c",
});
