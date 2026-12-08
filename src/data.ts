export type TurnStep = {
  distance: string;
  instruction: string;
  street: string;
  hazard?: string;
  /** Which arrow to draw (worked out from the instruction if missing). */
  maneuver?: string;
  /** Lane arrows for the next turn (only when it's close). */
  lanes?: { dirs: string[]; use: boolean }[];
  /** Highway sign, e.g. "EXIT 28B" or "I-5". */
  sign?: string;
  /** Where the road leads, from the highway signs. */
  toward?: string;
};

export type Place = {
  id: string;
  name: string;
  address: string;
  distance: string;
  minutes: number;
  category: string;
  /** Real-world position, used for search distance and routing. */
  lat: number;
  lng: number;
  /** Sample directions, only used if the routing service can't be reached. */
  turns: TurnStep[];
};

export const places: Place[] = [
  {
    id: "work",
    lat: 32.7196,
    lng: -117.1589,
    name: "Work",
    address: "600 B Street, San Diego",
    distance: "4.9 mi",
    minutes: 15,
    category: "Routine",
    turns: [
      {
        distance: "0.5 mi",
        instruction: "Turn right",
        street: "Main St",
        hazard: "Road work ahead",
      },
      { distance: "1.8 mi", instruction: "Continue straight", street: "6th Ave" },
      { distance: "0.2 mi", instruction: "Turn left", street: "B St" },
    ],
  },
  {
    id: "gym",
    lat: 32.7484,
    lng: -117.1559,
    name: "Gym",
    address: "1010 University Ave, San Diego",
    distance: "2.1 mi",
    minutes: 7,
    category: "Fitness",
    turns: [
      { distance: "0.3 mi", instruction: "Turn left", street: "30th St" },
      { distance: "1.4 mi", instruction: "Turn right", street: "University Ave" },
      { distance: "300 ft", instruction: "Destination is on the right", street: "University Ave" },
    ],
  },
  {
    id: "gas",
    lat: 32.7553,
    lng: -117.1302,
    name: "Gas station",
    address: "3015 El Cajon Blvd, San Diego",
    distance: "0.8 mi",
    minutes: 3,
    category: "Fuel",
    turns: [
      { distance: "0.2 mi", instruction: "Head east", street: "El Cajon Blvd" },
      { distance: "0.5 mi", instruction: "Keep right", street: "El Cajon Blvd" },
      { distance: "200 ft", instruction: "Destination is on the right", street: "El Cajon Blvd" },
    ],
  },
  {
    id: "balboa",
    lat: 32.7315,
    lng: -117.1504,
    name: "Balboa Park",
    address: "1549 El Prado, San Diego",
    distance: "6.2 mi",
    minutes: 18,
    category: "Park",
    turns: [
      {
        distance: "0.5 mi",
        instruction: "Turn right",
        street: "Main St",
        hazard: "Road work ahead",
      },
      { distance: "3.8 mi", instruction: "Continue north", street: "6th Ave" },
      { distance: "0.6 mi", instruction: "Turn right", street: "El Prado" },
    ],
  },
  {
    id: "airport",
    lat: 32.7336,
    lng: -117.1897,
    name: "San Diego Airport",
    address: "3225 N Harbor Dr, San Diego",
    distance: "5.8 mi",
    minutes: 16,
    category: "Airport",
    turns: [
      { distance: "1.1 mi", instruction: "Turn left", street: "W Grape St" },
      { distance: "3.9 mi", instruction: "Keep right", street: "N Harbor Dr" },
      {
        distance: "0.4 mi",
        instruction: "Follow signs for terminals",
        street: "Airport Terminal Rd",
      },
    ],
  },
  {
    id: "zoo",
    lat: 32.7353,
    lng: -117.149,
    name: "San Diego Zoo",
    address: "2920 Zoo Dr, San Diego",
    distance: "5.6 mi",
    minutes: 17,
    category: "Attraction",
    turns: [
      { distance: "1.2 mi", instruction: "Continue north", street: "Park Blvd" },
      { distance: "3.6 mi", instruction: "Keep left", street: "Park Blvd" },
      { distance: "0.3 mi", instruction: "Turn left", street: "Zoo Pl" },
    ],
  },
  {
    id: "seaport",
    lat: 32.7093,
    lng: -117.171,
    name: "Seaport Village",
    address: "849 W Harbor Dr, San Diego",
    distance: "3.4 mi",
    minutes: 11,
    category: "Shopping",
    turns: [
      { distance: "0.7 mi", instruction: "Turn right", street: "Broadway" },
      { distance: "2.1 mi", instruction: "Turn left", street: "N Harbor Dr" },
      { distance: "0.2 mi", instruction: "Turn right", street: "Kettner Blvd" },
    ],
  },
  {
    id: "petco",
    lat: 32.7073,
    lng: -117.1566,
    name: "Petco Park",
    address: "100 Park Blvd, San Diego",
    distance: "3.1 mi",
    minutes: 10,
    category: "Stadium",
    turns: [
      { distance: "0.9 mi", instruction: "Head south", street: "10th Ave" },
      { distance: "1.7 mi", instruction: "Turn right", street: "Imperial Ave" },
      { distance: "0.2 mi", instruction: "Turn left", street: "Park Blvd" },
    ],
  },
  {
    id: "coronado",
    lat: 32.6806,
    lng: -117.1787,
    name: "Hotel del Coronado",
    address: "1500 Orange Ave, Coronado",
    distance: "8.2 mi",
    minutes: 22,
    category: "Hotel",
    turns: [
      { distance: "1.5 mi", instruction: "Merge onto", street: "CA-75 S" },
      { distance: "5.8 mi", instruction: "Continue over the bridge", street: "CA-75 S" },
      { distance: "0.5 mi", instruction: "Turn right", street: "Orange Ave" },
    ],
  },
  {
    id: "ucsd",
    lat: 32.8801,
    lng: -117.234,
    name: "UC San Diego",
    address: "9500 Gilman Dr, La Jolla",
    distance: "13.4 mi",
    minutes: 25,
    category: "University",
    turns: [
      { distance: "1.8 mi", instruction: "Merge onto", street: "I-5 N" },
      { distance: "9.7 mi", instruction: "Take exit 28B", street: "La Jolla Village Dr" },
      { distance: "1.1 mi", instruction: "Turn right", street: "Gilman Dr" },
    ],
  },
  {
    id: "mission",
    lat: 32.7706,
    lng: -117.2521,
    name: "Mission Beach",
    address: "3000 Mission Blvd, San Diego",
    distance: "8.7 mi",
    minutes: 21,
    category: "Beach",
    turns: [
      { distance: "1.4 mi", instruction: "Take the ramp", street: "I-8 W" },
      { distance: "5.9 mi", instruction: "Turn right", street: "W Mission Bay Dr" },
      { distance: "0.8 mi", instruction: "Continue straight", street: "Mission Blvd" },
    ],
  },
  {
    id: "oldtown",
    lat: 32.7543,
    lng: -117.1976,
    name: "Old Town",
    address: "4002 Wallace St, San Diego",
    distance: "5.1 mi",
    minutes: 14,
    category: "Historic site",
    turns: [
      { distance: "1.3 mi", instruction: "Merge onto", street: "I-5 N" },
      { distance: "3.1 mi", instruction: "Take the Old Town exit", street: "Old Town Ave" },
      { distance: "0.4 mi", instruction: "Turn right", street: "Wallace St" },
    ],
  },
];

export const suggestions = [
  { label: "It's 5:00 · Work", placeId: "work", tone: "green" },
  { label: "Gym soon?", placeId: "gym", tone: "yellow" },
  { label: "Low on gas?", placeId: "gas", tone: "red" },
] as const;
