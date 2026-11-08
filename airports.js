/* Roster Sync — built-in airport list.
   Every airport Qantas lists as a current destination (Qantas "International flight routes" page and
   airconnect.live Qantas destinations, checked 2 Nov 2026), with its IANA time zone and, where checked,
   a link to the airport's own flight-information page.

   Row: [IATA, airport name, city, country, time zone, flight page, departures page, arrivals page]
   Coordinates (for weather) are in COORDS below; users can add airports in Settings ("Airport coordinates").
   - "flight page" is the airport's own flight information page (or its home page when that is the only
     official page found). Empty = not checked, so the app falls back to Flightradar24's airport board.
   - departures / arrivals are used for that direction when given; otherwise the flight page is used.
   Links were verified on 2 Nov 2026 by finding each page on the airport's own website.
   Users can add or override links in Settings ("Airport links"). */
(function (root) {
  'use strict';
  const ROWS = [
    // ---- Asia ----
    ['SIN', 'Changi', 'Singapore', 'Singapore', 'Asia/Singapore', 'https://www.changiairport.com/en/fly/flight-information.html'],
    ['HKG', 'Hong Kong International', 'Hong Kong', 'Hong Kong SAR', 'Asia/Hong_Kong', 'https://www.hongkongairport.com/', 'https://www.hongkongairport.com/en/flights/departures/passenger.page'],
    ['BLR', 'Kempegowda International', 'Bengaluru', 'India', 'Asia/Kolkata', 'https://www.bengaluruairport.com/travellers/flights/flight-information'],
    ['DEL', 'Indira Gandhi International', 'Delhi', 'India', 'Asia/Kolkata', 'https://www.newdelhiairport.in/live-flight-information/'],
    ['DPS', 'I Gusti Ngurah Rai International', 'Denpasar (Bali)', 'Indonesia', 'Asia/Makassar', 'https://ngurahrai.injourneyairports.id/'],
    ['CGK', 'Soekarno–Hatta International', 'Jakarta', 'Indonesia', 'Asia/Jakarta', 'https://soekarnohatta.injourneyairports.id/en/flight/information'],
    ['CTS', 'New Chitose', 'Sapporo', 'Japan', 'Asia/Tokyo', 'https://www.new-chitose-airport.jp/en/airport/', 'https://www.new-chitose-airport.jp/en/airport/fis/result/?ap=int&type=dep', 'https://www.new-chitose-airport.jp/en/airport/fis/result/?ap=int&type=arr'],
    ['HND', 'Haneda', 'Tokyo', 'Japan', 'Asia/Tokyo', 'https://tokyo-haneda.com/en/flight/index.html'],
    ['NRT', 'Narita International', 'Tokyo', 'Japan', 'Asia/Tokyo', 'https://www.narita-airport.jp/en/flight/', 'https://www.narita-airport.jp/en/flight/dep-search/'],
    ['MNL', 'Ninoy Aquino International', 'Manila', 'Philippines', 'Asia/Manila', 'https://www.miaa.gov.ph/index.php'],
    ['BKK', 'Suvarnabhumi', 'Bangkok', 'Thailand', 'Asia/Bangkok', 'https://suvarnabhumi.airportthai.co.th/flight'],
    ['DIL', 'Presidente Nicolau Lobato International', 'Dili', 'Timor-Leste', 'Asia/Dili', ''],
    // ---- Europe, UK, Africa ----
    ['LHR', 'Heathrow', 'London', 'United Kingdom', 'Europe/London', 'https://www.heathrow.com/', 'https://www.heathrow.com/departures'],
    ['CDG', 'Charles de Gaulle', 'Paris', 'France', 'Europe/Paris', 'https://www.parisaeroport.fr/en/passengers/flights/cdg', 'https://www.parisaeroport.fr/en/passengers/flights/information-flights-departures/cdg'],
    ['FCO', 'Fiumicino', 'Rome', 'Italy', 'Europe/Rome', 'https://www.adr.it/web/aeroporti-di-roma-en/pax-fco-realtime-flight'],
    ['JNB', 'O.R. Tambo International', 'Johannesburg', 'South Africa', 'Africa/Johannesburg', 'https://www.airports.co.za/airports/or-tambo-international-airport'],
    // ---- Americas ----
    ['LAX', 'Los Angeles International', 'Los Angeles', 'United States', 'America/Los_Angeles', 'https://www.flylax.com/'],
    ['SFO', 'San Francisco International', 'San Francisco', 'United States', 'America/Los_Angeles', ''],
    ['JFK', 'John F. Kennedy International', 'New York', 'United States', 'America/New_York', 'https://www.jfkairport.com/flights'],
    ['DFW', 'Dallas Fort Worth International', 'Dallas', 'United States', 'America/Chicago', 'https://dfwairport.com/flights/index.php'],
    ['HNL', 'Daniel K. Inouye International', 'Honolulu', 'United States', 'Pacific/Honolulu', 'https://airports.hawaii.gov/hnl/'],
    ['LAS', 'Harry Reid International', 'Las Vegas', 'United States', 'America/Los_Angeles', 'https://www.harryreidairport.com/', 'https://www.harryreidairport.com/flights/departing'],
    ['YVR', 'Vancouver International', 'Vancouver', 'Canada', 'America/Vancouver', 'https://www.yvr.ca/en/passengers/travel-planning', '', 'https://www.yvr.ca/en/passengers/flights/arriving-flights'],
    ['SCL', 'Arturo Merino Benítez International', 'Santiago', 'Chile', 'America/Santiago', 'https://www.nuevopudahuel.cl/fligths?language=en'],
    // ---- New Zealand ----
    ['AKL', 'Auckland', 'Auckland', 'New Zealand', 'Pacific/Auckland', 'https://www.aucklandairport.co.nz/'],
    ['CHC', 'Christchurch', 'Christchurch', 'New Zealand', 'Pacific/Auckland', 'https://www.christchurchairport.co.nz/travellers/flights/'],
    ['ZQN', 'Queenstown', 'Queenstown', 'New Zealand', 'Pacific/Auckland', 'https://www.queenstownairport.co.nz/'],
    ['WLG', 'Wellington', 'Wellington', 'New Zealand', 'Pacific/Auckland', 'https://www.wellingtonairport.co.nz/flights/', 'https://www.wellingtonairport.co.nz/flights/?direction=D', 'https://www.wellingtonairport.co.nz/flights/?direction=A'],
    // ---- Pacific Islands ----
    ['NAN', 'Nadi International', 'Nadi', 'Fiji', 'Pacific/Fiji', 'https://www.airportsfiji.com/nadi_aiport.php'],
    ['NOU', 'La Tontouta International', 'Nouméa', 'New Caledonia', 'Pacific/Noumea', ''],
    ['POM', 'Jacksons International', 'Port Moresby', 'Papua New Guinea', 'Pacific/Port_Moresby', ''],
    ['APW', 'Faleolo International', 'Apia', 'Samoa', 'Pacific/Apia', ''],
    ['TBU', 'Fuaʻamotu International', 'Nukuʻalofa', 'Tonga', 'Pacific/Tongatapu', ''],
    ['VLI', 'Bauerfield International', 'Port Vila', 'Vanuatu', 'Pacific/Efate', ''],
    ['HIR', 'Honiara International', 'Honiara', 'Solomon Islands', 'Pacific/Guadalcanal', ''],
    ['ROR', 'Roman Tmetuchl International', 'Koror', 'Palau', 'Pacific/Palau', ''],
    // ---- Australia: main cities ----
    ['SYD', 'Sydney Kingsford Smith', 'Sydney', 'Australia', 'Australia/Sydney', 'https://www.sydneyairport.com.au/flights'],
    ['MEL', 'Melbourne', 'Melbourne', 'Australia', 'Australia/Melbourne', 'https://www.melbourneairport.com.au/', 'https://www.melbourneairport.com.au/departures'],
    ['BNE', 'Brisbane', 'Brisbane', 'Australia', 'Australia/Brisbane', 'https://www.bne.com.au/passenger/flights/flight-radar'],
    ['PER', 'Perth', 'Perth', 'Australia', 'Australia/Perth', 'https://www.perthairport.com.au/flights/departures-and-arrivals'],
    ['ADL', 'Adelaide', 'Adelaide', 'Australia', 'Australia/Adelaide', 'https://www.adelaideairport.com.au/flight-information/flight-search/'],
    ['CBR', 'Canberra', 'Canberra', 'Australia', 'Australia/Sydney', 'https://www.canberraairport.com.au/'],
    ['OOL', 'Gold Coast', 'Gold Coast', 'Australia', 'Australia/Brisbane', 'https://www.goldcoastairport.com.au/fly/flight-information'],
    ['HBA', 'Hobart', 'Hobart', 'Australia', 'Australia/Hobart', 'https://hobartairport.com.au/flights/'],
    ['DRW', 'Darwin International', 'Darwin', 'Australia', 'Australia/Darwin', 'https://www.darwinairport.com.au/'],
    // ---- Australia: regional (QantasLink); links not checked, Flightradar24 fallback ----
    ['ABX', 'Albury', 'Albury', 'Australia', 'Australia/Sydney'], ['ASP', 'Alice Springs', 'Alice Springs', 'Australia', 'Australia/Darwin'],
    ['ARM', 'Armidale', 'Armidale', 'Australia', 'Australia/Sydney'], ['BNK', 'Ballina Byron Gateway', 'Ballina', 'Australia', 'Australia/Sydney'],
    ['BCI', 'Barcaldine', 'Barcaldine', 'Australia', 'Australia/Brisbane'], ['BXG', 'Bendigo', 'Bendigo', 'Australia', 'Australia/Melbourne'],
    ['BKQ', 'Blackall', 'Blackall', 'Australia', 'Australia/Brisbane'], ['BHQ', 'Broken Hill', 'Broken Hill', 'Australia', 'Australia/Broken_Hill'],
    ['BME', 'Broome International', 'Broome', 'Australia', 'Australia/Perth'], ['BDB', 'Bundaberg', 'Bundaberg', 'Australia', 'Australia/Brisbane'],
    ['BWT', 'Burnie', 'Burnie', 'Australia', 'Australia/Hobart'], ['CNS', 'Cairns', 'Cairns', 'Australia', 'Australia/Brisbane'],
    ['XCH', 'Christmas Island', 'Christmas Island', 'Australia', 'Indian/Christmas'], ['CNJ', 'Cloncurry', 'Cloncurry', 'Australia', 'Australia/Brisbane'],
    ['CCK', 'Cocos (Keeling) Islands', 'West Island', 'Australia', 'Indian/Cocos'], ['CFS', 'Coffs Harbour', 'Coffs Harbour', 'Australia', 'Australia/Sydney'],
    ['OOM', 'Cooma–Snowy Mountains', 'Cooma', 'Australia', 'Australia/Sydney'], ['DPO', 'Devonport', 'Devonport', 'Australia', 'Australia/Hobart'],
    ['DBO', 'Dubbo', 'Dubbo', 'Australia', 'Australia/Sydney'], ['EMD', 'Emerald', 'Emerald', 'Australia', 'Australia/Brisbane'],
    ['LEA', 'Learmonth', 'Exmouth', 'Australia', 'Australia/Perth'], ['GET', 'Geraldton', 'Geraldton', 'Australia', 'Australia/Perth'],
    ['GLT', 'Gladstone', 'Gladstone', 'Australia', 'Australia/Brisbane'], ['HTI', 'Hamilton Island', 'Hamilton Island', 'Australia', 'Australia/Lindeman'],
    ['HVB', 'Hervey Bay', 'Hervey Bay', 'Australia', 'Australia/Brisbane'], ['HID', 'Horn Island', 'Horn Island', 'Australia', 'Australia/Brisbane'],
    ['KGI', 'Kalgoorlie-Boulder', 'Kalgoorlie', 'Australia', 'Australia/Perth'], ['KGC', 'Kingscote', 'Kangaroo Island', 'Australia', 'Australia/Adelaide'],
    ['KTA', 'Karratha', 'Karratha', 'Australia', 'Australia/Perth'], ['LST', 'Launceston', 'Launceston', 'Australia', 'Australia/Hobart'],
    ['LRE', 'Longreach', 'Longreach', 'Australia', 'Australia/Brisbane'], ['MKY', 'Mackay', 'Mackay', 'Australia', 'Australia/Brisbane'],
    ['MQL', 'Mildura', 'Mildura', 'Australia', 'Australia/Melbourne'], ['MOV', 'Moranbah', 'Moranbah', 'Australia', 'Australia/Brisbane'],
    ['MRZ', 'Moree', 'Moree', 'Australia', 'Australia/Sydney'], ['ISA', 'Mount Isa', 'Mount Isa', 'Australia', 'Australia/Brisbane'],
    ['NTL', 'Newcastle', 'Newcastle', 'Australia', 'Australia/Sydney'], ['ZNE', 'Newman', 'Newman', 'Australia', 'Australia/Perth'],
    ['OAG', 'Orange', 'Orange', 'Australia', 'Australia/Sydney'], ['PBO', 'Paraburdoo', 'Paraburdoo', 'Australia', 'Australia/Perth'],
    ['PHE', 'Port Hedland International', 'Port Hedland', 'Australia', 'Australia/Perth'], ['PLO', 'Port Lincoln', 'Port Lincoln', 'Australia', 'Australia/Adelaide'],
    ['PQQ', 'Port Macquarie', 'Port Macquarie', 'Australia', 'Australia/Sydney'], ['PPP', 'Whitsunday Coast', 'Proserpine', 'Australia', 'Australia/Brisbane'],
    ['ROK', 'Rockhampton', 'Rockhampton', 'Australia', 'Australia/Brisbane'], ['MCY', 'Sunshine Coast', 'Sunshine Coast', 'Australia', 'Australia/Brisbane'],
    ['TMW', 'Tamworth', 'Tamworth', 'Australia', 'Australia/Sydney'], ['WTB', 'Toowoomba Wellcamp', 'Toowoomba', 'Australia', 'Australia/Brisbane'],
    ['TSV', 'Townsville', 'Townsville', 'Australia', 'Australia/Brisbane'], ['WGA', 'Wagga Wagga', 'Wagga Wagga', 'Australia', 'Australia/Sydney'],
    ['WEI', 'Weipa', 'Weipa', 'Australia', 'Australia/Brisbane'], ['WYA', 'Whyalla', 'Whyalla', 'Australia', 'Australia/Adelaide'],
  ];
  // Airport reference points (latitude, longitude), for weather forecasts (v0.5). Rounded to 3 decimals (about 100 m).
  const COORDS = {
    SIN: [1.364, 103.992], HKG: [22.308, 113.918], BLR: [13.198, 77.706], DEL: [28.556, 77.100], DPS: [-8.748, 115.167],
    CGK: [-6.126, 106.656], CTS: [42.775, 141.692], HND: [35.549, 139.780], NRT: [35.772, 140.393], MNL: [14.509, 121.020],
    BKK: [13.690, 100.750], DIL: [-8.547, 125.525], LHR: [51.470, -0.454], CDG: [49.010, 2.548], FCO: [41.800, 12.239],
    JNB: [-26.139, 28.246], LAX: [33.942, -118.408], SFO: [37.619, -122.375], JFK: [40.640, -73.779], DFW: [32.897, -97.038],
    HNL: [21.319, -157.922], LAS: [36.084, -115.154], YVR: [49.195, -123.184], SCL: [-33.393, -70.786], AKL: [-37.008, 174.792],
    CHC: [-43.489, 172.532], ZQN: [-45.021, 168.739], WLG: [-41.327, 174.805], NAN: [-17.755, 177.443], NOU: [-22.014, 166.213],
    POM: [-9.443, 147.220], APW: [-13.830, -172.008], TBU: [-21.241, -175.150], VLI: [-17.699, 168.320], HIR: [-9.428, 160.055],
    ROR: [7.367, 134.544], SYD: [-33.946, 151.177], MEL: [-37.669, 144.841], BNE: [-27.384, 153.117], PER: [-31.940, 115.967],
    ADL: [-34.945, 138.531], CBR: [-35.307, 149.195], OOL: [-28.164, 153.505], HBA: [-42.836, 147.510], DRW: [-12.415, 130.877],
    ABX: [-36.068, 146.958], ASP: [-23.807, 133.902], ARM: [-30.528, 151.617], BNK: [-28.834, 153.562], BCI: [-23.565, 145.307],
    BXG: [-36.739, 144.330], BKQ: [-24.428, 145.429], BHQ: [-32.001, 141.472], BME: [-17.945, 122.232], BDB: [-24.904, 152.319],
    BWT: [-40.999, 145.731], CNS: [-16.886, 145.755], XCH: [-10.451, 105.690], CNJ: [-20.669, 140.504], CCK: [-12.189, 96.834],
    CFS: [-30.320, 153.116], OOM: [-36.301, 148.974], DPO: [-41.170, 146.430], DBO: [-32.217, 148.575], EMD: [-23.568, 148.179],
    LEA: [-22.236, 114.089], GET: [-28.796, 114.707], GLT: [-23.870, 151.223], HTI: [-20.358, 148.952], HVB: [-25.319, 152.880],
    HID: [-10.586, 142.290], KGI: [-30.789, 121.462], KGC: [-35.714, 137.521], KTA: [-20.712, 116.774], LST: [-41.545, 147.214],
    LRE: [-23.434, 144.280], MKY: [-21.172, 149.180], MQL: [-34.229, 142.086], MOV: [-22.058, 148.077], MRZ: [-29.499, 149.845],
    ISA: [-20.664, 139.489], NTL: [-32.795, 151.834], ZNE: [-23.418, 119.803], OAG: [-33.382, 149.133], PBO: [-23.171, 117.745],
    PHE: [-20.378, 118.626], PLO: [-34.605, 135.880], PQQ: [-31.436, 152.863], PPP: [-20.495, 148.552], ROK: [-23.382, 150.475],
    MCY: [-26.603, 153.091], TMW: [-31.084, 150.847], WTB: [-27.558, 151.793], TSV: [-19.252, 146.765], WGA: [-35.165, 147.466],
    WEI: [-12.679, 141.925], WYA: [-33.059, 137.514],
  };
  const AIRPORTS = {};
  ROWS.forEach(([iata, name, city, country, tz, url, dep, arr]) => { const c = COORDS[iata] || []; AIRPORTS[iata] = { iata, name, city, country, tz, url: url || '', dep: dep || '', arr: arr || '', lat: c[0], lon: c[1] }; });
  const api = { AIRPORTS, CHECKED: '2026-11-02' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RosterAirports = api;
})(typeof window !== 'undefined' ? window : globalThis);
