/** Starter cities. `cpcb` is the city name as used in the data.gov.in CPCB feed. Coordinates are city centres. */
export interface City {
  id: string;
  name: string;
  lat: number;
  lon: number;
  cpcb: string;
}
export const CITIES: readonly City[] = [
  { id: "delhi", name: "Delhi NCR", lat: 28.6139, lon: 77.209, cpcb: "Delhi" },
  { id: "noida", name: "Noida", lat: 28.5355, lon: 77.391, cpcb: "Noida" },
  { id: "gurugram", name: "Gurugram", lat: 28.4595, lon: 77.0266, cpcb: "Gurugram" },
  { id: "ghaziabad", name: "Ghaziabad", lat: 28.6692, lon: 77.4538, cpcb: "Ghaziabad" },
  { id: "faridabad", name: "Faridabad", lat: 28.4089, lon: 77.3178, cpcb: "Faridabad" },
  { id: "mumbai", name: "Mumbai", lat: 19.076, lon: 72.8777, cpcb: "Mumbai" },
  { id: "kolkata", name: "Kolkata", lat: 22.5726, lon: 88.3639, cpcb: "Kolkata" },
  { id: "chennai", name: "Chennai", lat: 13.0827, lon: 80.2707, cpcb: "Chennai" },
  { id: "bengaluru", name: "Bengaluru", lat: 12.9716, lon: 77.5946, cpcb: "Bengaluru" },
  { id: "hyderabad", name: "Hyderabad", lat: 17.385, lon: 78.4867, cpcb: "Hyderabad" },
  { id: "visakhapatnam", name: "Visakhapatnam", lat: 17.6868, lon: 83.2185, cpcb: "Visakhapatnam" },
  { id: "vijayawada", name: "Vijayawada", lat: 16.5062, lon: 80.648, cpcb: "Vijayawada" },
  { id: "pune", name: "Pune", lat: 18.5204, lon: 73.8567, cpcb: "Pune" },
  { id: "ahmedabad", name: "Ahmedabad", lat: 23.0225, lon: 72.5714, cpcb: "Ahmedabad" },
  { id: "jaipur", name: "Jaipur", lat: 26.9124, lon: 75.7873, cpcb: "Jaipur" },
  { id: "lucknow", name: "Lucknow", lat: 26.8467, lon: 80.9462, cpcb: "Lucknow" },
  { id: "kanpur", name: "Kanpur", lat: 26.4499, lon: 80.3319, cpcb: "Kanpur" },
  { id: "patna", name: "Patna", lat: 25.5941, lon: 85.1376, cpcb: "Patna" },
  { id: "chandigarh", name: "Chandigarh", lat: 30.7333, lon: 76.7794, cpcb: "Chandigarh" },
  { id: "bhopal", name: "Bhopal", lat: 23.2599, lon: 77.4126, cpcb: "Bhopal" },
];
export const cityById = (id: string) => CITIES.find((c) => c.id === id);
