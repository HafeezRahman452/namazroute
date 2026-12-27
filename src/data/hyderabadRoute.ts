import { RouteWaypoint } from '../types/masjid';

/**
 * Realistic road corridor through Hyderabad along NH-65 (Vijayawada Highway):
 * Dilsukhnagar -> Chaitanyapuri -> Kothapet -> LB Nagar -> Vanasthalipuram ->
 * Auto Nagar -> Hayathnagar -> Pedda Amberpet Outer -> Abdullapurmet Highway -> Ramoji Stretch
 */
export const HYDERABAD_ROUTE_WAYPOINTS: RouteWaypoint[] = [
  {
    lat: 17.3688,
    lng: 78.5268,
    locality: 'Dilsukhnagar',
    roadLabel: 'NH 65 · Dilsukhnagar Main Rd',
    isHighwayStretch: false,
  },
  {
    lat: 17.3684,
    lng: 78.5352,
    locality: 'Chaitanyapuri',
    roadLabel: 'NH 65 · Chaitanyapuri Metro',
    isHighwayStretch: false,
  },
  {
    lat: 17.3692,
    lng: 78.5458,
    locality: 'Kothapet',
    roadLabel: 'NH 65 · Kothapet X Roads',
    isHighwayStretch: false,
  },
  {
    lat: 17.3595,
    lng: 78.5495,
    locality: 'Kothapet South',
    roadLabel: 'NH 65 · Near Victoria Memorial',
    isHighwayStretch: false,
  },
  {
    lat: 17.3468,
    lng: 78.5526,
    locality: 'LB Nagar',
    roadLabel: 'LB Nagar Ring Road Junction',
    isHighwayStretch: false,
  },
  {
    lat: 17.3354,
    lng: 78.5698,
    locality: 'Vanasthalipuram',
    roadLabel: 'NH 65 · Panama Godowns',
    isHighwayStretch: false,
  },
  {
    lat: 17.3268,
    lng: 78.5895,
    locality: 'Auto Nagar',
    roadLabel: 'NH 65 · Sushma X Roads',
    isHighwayStretch: false,
  },
  {
    lat: 17.3235,
    lng: 78.6062,
    locality: 'Hayathnagar',
    roadLabel: 'NH 65 · Hayathnagar Bus Stand',
    isHighwayStretch: false,
  },
  {
    lat: 17.3192,
    lng: 78.6345,
    locality: 'Hayathnagar Outer',
    roadLabel: 'NH 65 · Outer Highway Stretch',
    isHighwayStretch: true,
  },
  {
    lat: 17.3135,
    lng: 78.6720,
    locality: 'Pedda Amberpet',
    roadLabel: 'NH 65 · ORR Exit 11 Highway',
    isHighwayStretch: true,
  },
  {
    lat: 17.3055,
    lng: 78.7295,
    locality: 'Abdullapurmet',
    roadLabel: 'NH 65 · Vijayawada Highway',
    isHighwayStretch: true,
  },
  {
    lat: 17.2962,
    lng: 78.7985,
    locality: 'Batasingaram Outer',
    roadLabel: 'NH 65 · Ramoji Highway Stretch',
    isHighwayStretch: true,
  },
];
