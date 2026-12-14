// The DVLA number plate lookup gives the make, colour and year but never the model, so the customer picks it from this
// short list (or types their own). Common UK models per make; no network call. Keys are the DVLA make, upper case.
export const MODELS = {
  'ABARTH': ['500', '595', '695', '124 Spider'],
  'ALFA ROMEO': ['Giulietta', 'Giulia', 'Mito', 'Stelvio', 'Tonale'],
  'AUDI': ['A1', 'A3', 'A4', 'A5', 'A6', 'Q2', 'Q3', 'Q5', 'TT', 'S3', 'RS3'],
  'BMW': ['1 Series', '2 Series', '3 Series', '4 Series', '5 Series', 'X1', 'X3', 'X5', 'M2', 'M3', 'M4', 'Z4'],
  'CITROEN': ['C1', 'C3', 'C4', 'C3 Aircross', 'C5 Aircross', 'Berlingo', 'DS3'],
  'CUPRA': ['Born', 'Formentor', 'Leon', 'Ateca'],
  'DACIA': ['Sandero', 'Sandero Stepway', 'Duster', 'Jogger'],
  'DS': ['DS3', 'DS4', 'DS7'],
  'FIAT': ['500', 'Panda', 'Punto', 'Tipo', '500X'],
  'FORD': ['Fiesta', 'Focus', 'Puma', 'Kuga', 'Mondeo', 'Mustang', 'EcoSport', 'Ka', 'Ranger', 'Transit Custom'],
  'HONDA': ['Civic', 'Jazz', 'CR-V', 'HR-V', 'Civic Type R'],
  'HYUNDAI': ['i10', 'i20', 'i30', 'Tucson', 'Kona', 'i30 N', 'Ioniq 5'],
  'JAGUAR': ['XE', 'XF', 'F-Pace', 'E-Pace', 'F-Type'],
  'JEEP': ['Renegade', 'Compass', 'Wrangler'],
  'KIA': ['Picanto', 'Rio', 'Ceed', 'Proceed', 'Sportage', 'Niro', 'Stinger', 'EV6'],
  'LAND ROVER': ['Range Rover Evoque', 'Range Rover Sport', 'Discovery Sport', 'Defender', 'Range Rover Velar'],
  'LEXUS': ['CT', 'IS', 'NX', 'UX', 'RX'],
  'MAZDA': ['Mazda2', 'Mazda3', 'Mazda6', 'MX-5', 'CX-3', 'CX-5'],
  'MERCEDES-BENZ': ['A Class', 'C Class', 'E Class', 'CLA', 'GLA', 'GLC', 'A45', 'C63'],
  'MG': ['MG3', 'MG4', 'ZS', 'HS', 'MG5'],
  'MINI': ['Cooper', 'Cooper S', 'John Cooper Works', 'Countryman', 'Clubman', 'One'],
  'MITSUBISHI': ['ASX', 'Outlander', 'L200', 'Lancer'],
  'NISSAN': ['Micra', 'Juke', 'Qashqai', 'X-Trail', 'Leaf', '350Z', '370Z', 'GT-R'],
  'PEUGEOT': ['108', '208', '308', '2008', '3008', '5008'],
  'PORSCHE': ['911', 'Cayman', 'Boxster', 'Macan', 'Cayenne', 'Taycan'],
  'RENAULT': ['Clio', 'Megane', 'Captur', 'Kadjar', 'Twingo', 'Zoe', 'Arkana'],
  'SEAT': ['Ibiza', 'Leon', 'Arona', 'Ateca', 'Mii', 'Tarraco'],
  'SKODA': ['Fabia', 'Octavia', 'Superb', 'Kamiq', 'Karoq', 'Kodiaq', 'Citigo', 'Scala'],
  'SMART': ['ForTwo', 'ForFour'],
  'SUBARU': ['Impreza', 'WRX', 'BRZ', 'Forester', 'XV'],
  'SUZUKI': ['Swift', 'Swift Sport', 'Vitara', 'Ignis', 'Jimny'],
  'TESLA': ['Model 3', 'Model Y', 'Model S'],
  'TOYOTA': ['Aygo', 'Yaris', 'Corolla', 'C-HR', 'RAV4', 'GR86', 'GR Yaris', 'Supra', 'Prius'],
  'VAUXHALL': ['Corsa', 'Astra', 'Mokka', 'Insignia', 'Crossland', 'Grandland', 'Adam', 'Viva'],
  'VOLKSWAGEN': ['Polo', 'Golf', 'Golf GTI', 'Golf R', 'T-Roc', 'Tiguan', 'Passat', 'Up', 'Scirocco', 'Arteon', 'Transporter'],
  'VOLVO': ['V40', 'V60', 'XC40', 'XC60', 'XC90', 'S60'],
};

export function modelsFor(make) {
  return MODELS[String(make || '').toUpperCase().trim()] || [];
}

// "2012 Volkswagen Golf": what the studio and the scan page call the car once the model is picked.
export function carTitle({ year, make }, model) {
  return [year, make, String(model || '').trim()].filter(Boolean).join(' ').slice(0, 60);
}
