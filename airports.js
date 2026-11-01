/* Roster Sync — built-in airport list.
   Every airport Qantas lists as a current destination (Qantas "International flight routes" page and
   airconnect.live Qantas destinations, checked 2 Nov 2026), with its IANA time zone and, where checked,
   a link to the airport's own flight-information page.

   Row: [IATA, airport name, city, country, time zone, flight page, departures page, arrivals page]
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
  const AIRPORTS = {};
  ROWS.forEach(([iata, name, city, country, tz, url, dep, arr]) => { AIRPORTS[iata] = { iata, name, city, country, tz, url: url || '', dep: dep || '', arr: arr || '' }; });
  const api = { AIRPORTS, CHECKED: '2026-11-02' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RosterAirports = api;
})(typeof window !== 'undefined' ? window : globalThis);
