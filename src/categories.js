export const categories = [
  {
    id: 'very-important', name: 'Very Important',
    names: ['Charcoal','Nitrate','Copper','Carbonated Steel','Aluminum Alloy','Firearm Parts','Titanium Alloy','Electric Torch','Metal Gear','Spring','Gun Oil','Steel Pipe','Gold Chalice','Chakra Oil','OBD Scanner'],
  },
  {
    id: 'inside-clubhouse', name: 'Inside Clubhouse',
    names: ['.40 S&W Ammo','.45 Automatic Ammo','.50 AE Ammo','12 Gauge Shell','5.56x45 Ammo','762.39 Ammo','762.54 Ammo','9mm Ammo','0.380 Ammo','AK47','AP Pistol','Armor','Deagles','Double Barrel Shotgun','Dracos','Famas','Firearm Repair Kit','MK2 Pistol','Molotov','MPX','PKM','Pump Shotgun','SawedOff Shotgun','Scorpion','SP 45','SwitchBlades','Tech-9','Thompson','Timed C4','Trojan Armor','UZI','VP Pistol','WM29','Chakra Oil','Gauze','Bandages','Vicodin','Pain Relief Stuff','GPS Transceiver','Club Bitcoin','GPS','SAFE','Firearm Body','Bobcat Card','Bobcat Security Card','OBD Scanner','EMP','Violet Key Card','Thermite','Bank Keycard','Ornate Gold Cross'],
  },
  {
    id: 'refined-metal', name: 'Refined Metal',
    names: ['Aluminum','Gold','Hardened Steel','Iron','Platinum','Steel','Titanium','Refined Oil','Wood Planks','Copper Coils'],
  },
  {
    id: 'overflow', name: 'Overflow',
    names: ['Spring','Copper','Gun Oil','Electric Torch','Steel Pipes','Metal Gears'],
  },
  {
    id: 'eletronic', name: 'Eletronic',
    names: ['Electronic Gadget','NA Phones','Electronic Parts','Jerry Can (Club Use)','Angle Grinder','Wirecutters','Packaged USB Drive','USB'],
  },
  {
    id: 'work-box', name: 'Work Box',
    names: ['Hacking Laptop','Advanced Hacking L','Hacking Phone','Advanced Hacking P','Respirators','OBD Laptop','Fine Powder','Duffle Bag/Masks','Screwdriver','Chem Gloves','Laptop Black','Pliers','Aqua USB','Green USB','Circuit Boards','Mag Reader','Lockpick','Advance Lockpick','Jerry Can','Drill','Wire Cutter','Sticky Tape','XP-ZC Data Card','Pestle and Mortar','Safe Dialer','Black USBs','W. Wireless Sim Card','Makeup Brush','Generator','Fake Plates','Prepaid Phone','Link Stream Cable','UV Flashlight','Acetic Anhydride','Boiling Flask','Sprunk Ice/Lite','White/Silver USB','Pink USB','GPS Transceiver'],
  },
  {
    id: 'shitbox', name: 'Shitbox',
    names: ['Glass','Glue','Ductape','Plastic','Glass Bottle','Empty Water Bottles','Generic Fiber','Nails','ToothBrush','Straw','Baling Twine','Rope','Barrel','Watering Can','Hemp Cloth','Lighter','Ziptie','PortaLoo','Liquid Container','Oil','Gold Pan','Ethanol','Repair Kits','Binoculars','Gold Rolex/Necklace/Bracelet','Rusty Screws','Shovel','Guitar','Angle Grinder','GPS','Phone Case','Keychains','Nuts','Boar Hide','Animal Bones','Plastic Bags','Coca Seeds','Jute Seed','Sudafed Bottle','Lithium Pack','Pruning Shears','Tire Iron','Black Mask','GTY Cups','Peyote','Wired Headphones','Paper','5g signal blocker','Wax Paper','Pill Binder','Mattress Scrap','Old Boot','N Exosure 5 Pack','Kifflom Kush Bud','Filled Trash Bag','Lost Stocking','Corn Seed','Silver Braclet','Joints','Money Counter','A Quarter'],
  },
  {
    id: 'paint-art', name: 'Paint Art',
    names: ['Paper','Lost Stencil','Spraycans','Rags','Paint Thinner','Sparycans (Art 2)','Paint Thinner (Art 2)'],
  },
  {
    id: 'event', name: 'Event',
    names: ['Hazmat Suit','Military Cloth','Military Thread','Military Patch','Sub 13 AC','Chemical Glow Stick','Green Dye','Yellow Dye','Black Dye','White Dye','Purple Dye','Red Dye','Orange Dye','Metal Panel','Mulderite','Hydraulic Cutter','Halloween Buckets','Christmas Gifts','Christmas Ribbon','Chritsmas Lights','Easter Eggs'],
  },
  {
    id: 'electronic-storage', name: 'Electronic Storage',
    names: ['Phones','Tablet','Radio','Link Stream Cable'],
  },
  {
    id: 'health', name: 'Health',
    names: ['Pain Relief Stuff','Disposable Mask','Bandages/Gauze','Vicodin','Nitrate Gloves'],
  },
  {
    id: 'mechanic-shop', name: 'Mechanic Shop',
    names: ['Repair Parts','Vehicle R-K','Tire R-K','Mech Shop Aluminum','Jerry Can','Pay Terminals','Jack Stand','Car Wax','Squeegee','Digital Compass','Toy Box','Diagnose Tool','Fuel Tools','Body Fixer','Engine Wrench','Fire Extinguisher','Dynamite','Jemkins Wallet','Candy Bucket','Candy','Candy MK2 Pistol'],
  },
  {
    id: 'toybox', name: 'Toybox',
    names: ['MK2 Pistol','Deagle','Knife','Bats','Crowbar','Hammer','Wrench','Flashlight','UV Flashlighi','Switch Blade','Broken Bottle','.50 AE Ammo'],
  },
  {
    id: 'ammo-box', name: 'Ammo Box',
    names: ['Armor','Trojan Armor'],
  },
  {
    id: 'raw-mats-limestone', name: 'Raw Mats & Limestone',
    names: ['Raw Aluminium','Raw Cobalt','Raw Iron','Raw Platinum','Raw Steel','Raw Titanium','Limestone Bag'],
  },
];

export function normalizeCategoryName(name) {
  return String(name).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}
