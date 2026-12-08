// Fictional squads. Country names only; every player name is invented.
// Line format: Name|role|bats|bat|bowl|bowlType|field
// role: BAT, WK, AR, BWL. bats: R/L. ratings 0-99.
const RAW = [
  {
    code: 'IND', name: 'India', c1: '#1f4fb8', c2: '#ff8c1a', helmet: '#0f2a6b', trouser: '#1a3f91', sky: 'Mumbai',
    p: [
      'Aarav Deshpande|BAT|R|86|12|OB|78', 'Kabir Malhotra|BAT|L|84|10|RM|80', 'Vihaan Rao|BAT|R|89|20|OB|82',
      'Ishaan Kulkarni|BAT|R|81|30|LB|76', 'Rohan Bhatia|WK|R|79|0||85', 'Aditya Pillai|AR|L|74|73|SLA|80',
      'Nikhil Chauhan|AR|R|70|75|RFM|78', 'Manav Iyengar|BWL|R|36|83|LB|70', 'Tejas Sawant|BWL|R|28|87|RF|74',
      'Arjun Sandhu|BWL|L|24|84|LFM|72', 'Pranav Hegde|BWL|R|18|80|RFM|70',
    ],
  },
  {
    code: 'AUS', name: 'Australia', c1: '#f2c230', c2: '#0b5d3b', helmet: '#0b5d3b', trouser: '#d9a91e', sky: 'Melbourne',
    p: [
      'Liam Thornton|BAT|R|85|10|RM|80', 'Jack Callister|BAT|L|83|15|OB|78', 'Cooper Hargreaves|BAT|R|88|25|LB|82',
      'Noah Whitfield|BAT|R|81|40|RM|84', 'Riley Ashdown|WK|R|78|0||86', 'Hamish Kerrigan|AR|R|76|73|RFM|82',
      'Toby Lancaster|AR|L|70|70|SLA|78', 'Sam Pemberton|BWL|R|33|82|LB|72', 'Josh Brannigan|BWL|R|30|88|RF|76',
      'Lachlan Redmond|BWL|L|26|85|LF|74', 'Declan Moorcroft|BWL|R|21|82|RFM|72',
    ],
  },
  {
    code: 'ENG', name: 'England', c1: '#1c2e6e', c2: '#e0303f', helmet: '#141f4a', trouser: '#16255a', sky: 'London',
    p: [
      'Oliver Ashby|BAT|R|84|10|RM|80', 'Harry Fenwick|BAT|L|82|12|OB|78', 'George Whitlock|BAT|R|86|30|OB|80',
      'Alfie Brookes|BAT|R|80|35|RM|82', 'Charlie Pendleton|WK|R|79|0||84', 'Freddie Marlow|AR|R|75|72|RFM|80',
      'Archie Dunmore|AR|L|70|74|SLA|78', 'Theo Ramsden|BWL|R|38|79|OB|72', 'Max Hollins|BWL|R|30|86|RF|74',
      'Edward Cartwright|BWL|L|26|83|LFM|72', 'Sam Kilbride|BWL|R|22|81|RFM|70',
    ],
  },
  {
    code: 'PAK', name: 'Pakistan', c1: '#0a6b3b', c2: '#c9e265', helmet: '#05482a', trouser: '#08592f', sky: 'Lahore',
    p: [
      'Hamza Qureshi|BAT|R|84|10|RM|78', 'Bilal Siddiqui|BAT|L|83|15|OB|76', 'Usman Farooqi|BAT|R|87|20|LB|80',
      'Zain Abbasi|BAT|R|80|35|OB|78', 'Faraz Mirza|WK|R|78|0||84', 'Danish Rafique|AR|L|74|73|SLA|78',
      'Saad Haider|AR|R|70|75|RFM|78', 'Ahsan Javed|BWL|R|34|83|LB|70', 'Taimur Khalid|BWL|R|30|89|RF|72',
      'Asad Niazi|BWL|L|26|86|LF|72', 'Waqas Rana|BWL|R|20|82|RFM|70',
    ],
  },
  {
    code: 'RSA', name: 'South Africa', c1: '#006a4e', c2: '#ffb81c', helmet: '#00402f', trouser: '#005a42', sky: 'Cape Town',
    p: [
      'Ruan Visagie|BAT|L|84|10|RM|82', 'Thabo Mokoena|BAT|R|82|15|OB|80', 'Sipho Ndlovu|BAT|R|86|25|RM|82',
      'Pieter Joubert|BAT|R|80|30|OB|84', 'Kyle Fourie|WK|R|78|0||86', 'Wian Marais|AR|R|75|72|RFM|82',
      'Lwazi Dlamini|AR|L|70|74|LWS|80', 'Keagan Lombard|BWL|R|35|79|OB|74', 'Mpho Radebe|BWL|R|30|88|RF|76',
      'Jandre Swart|BWL|L|25|84|LF|74', 'Lutho Sithole|BWL|R|20|82|RFM|72',
    ],
  },
  {
    code: 'NZ', name: 'New Zealand', c1: '#151515', c2: '#5bc2c0', helmet: '#0a0a0a', trouser: '#1d1d1d', sky: 'Auckland',
    p: [
      'Finn Gallagher|BAT|L|83|10|RM|82', 'Ollie Tremain|BAT|R|81|15|OB|80', 'Ryder Fitzgerald|BAT|R|85|25|OB|84',
      'Tama Rangi|BAT|R|79|30|RM|82', 'Hugo Strand|WK|R|77|0||85', 'Mason Ashworth|AR|R|74|72|RFM|82',
      'Nico Faleolo|AR|L|72|71|SLA|80', 'Ethan Purdie|BWL|R|36|78|OB|74', 'Ruben Tukino|BWL|R|30|87|RF|76',
      'Cody Halvorsen|BWL|L|26|84|LF|74', 'Jamie Whare|BWL|R|22|81|RFM|72',
    ],
  },
  {
    code: 'SL', name: 'Sri Lanka', c1: '#1a3e8c', c2: '#f7c600', helmet: '#102a63', trouser: '#163576', sky: 'Colombo',
    p: [
      'Dineth Wijesuriya|BAT|L|82|10|OB|78', 'Kasun Amarasekara|BAT|R|81|15|OB|76', 'Sahan Wickremaratne|BAT|R|85|25|LB|80',
      'Nuwan Dissanayake|BAT|R|79|30|OB|78', 'Chamod Liyanage|WK|R|76|0||84', 'Ravindu Senanayake|AR|L|73|74|SLA|78',
      'Isuru Jayakody|AR|R|69|72|RFM|76', 'Tharindu Ekanayake|BWL|R|32|82|LB|72', 'Chanuka Bandara|BWL|R|28|84|RF|72',
      'Hasitha Ranasinghe|BWL|L|24|82|LFM|70', 'Kavindu Abeysekera|BWL|R|20|80|OB|70',
    ],
  },
  {
    code: 'WI', name: 'West Indies', c1: '#7a1e2e', c2: '#f2b33d', helmet: '#4f1019', trouser: '#681826', sky: 'Bridgetown',
    p: [
      'Jaden Clarke|BAT|L|83|10|RM|80', 'Kyle Alleyne|BAT|R|82|15|OB|78', 'Marlon Gittens|BAT|R|86|25|RM|80',
      'Tevin Greaves|BAT|R|80|35|OB|80', 'Devon Lashley|WK|R|77|0||82', 'Akeem Payne|AR|R|78|74|RFM|80',
      'Jerome Cumberbatch|AR|L|72|72|SLA|78', 'Shane Lewin|BWL|R|34|79|LB|72', 'Oshane Grant|BWL|R|30|88|RF|74',
      'Nyron Forde|BWL|L|26|84|LF|72', 'Keon Bascombe|BWL|R|22|81|RFM|72',
    ],
  },
  {
    code: 'BAN', name: 'Bangladesh', c1: '#00704a', c2: '#f42a41', helmet: '#004d33', trouser: '#005f3f', sky: 'Dhaka',
    p: [
      'Tanvir Hasnat|BAT|L|81|10|OB|78', 'Arif Chowdhury|BAT|R|80|15|OB|76', 'Rakibul Karim|BAT|R|84|25|OB|78',
      'Imran Talukder|BAT|R|78|30|RM|78', 'Sabbir Akand|WK|R|76|0||82', 'Mahin Sarkar|AR|L|72|74|SLA|78',
      'Ashik Mondal|AR|R|68|71|RFM|76', 'Nayeem Bhuiyan|BWL|R|30|79|OB|72', 'Habib Molla|BWL|R|26|82|RF|72',
      'Fahim Uddin|BWL|L|24|81|LFM|70', 'Jahid Alam|BWL|R|20|79|RFM|70',
    ],
  },
  {
    code: 'AFG', name: 'Afghanistan', c1: '#1f5aa6', c2: '#d32011', helmet: '#123d75', trouser: '#194c8c', sky: 'Kabul',
    p: [
      'Zubair Karimi|BAT|R|82|10|OB|78', 'Nasir Sultani|BAT|L|80|15|OB|76', 'Sadiq Durrani|BAT|R|83|25|LB|78',
      'Farid Habibi|BAT|R|78|30|RM|78', 'Jawed Popal|WK|R|76|0||82', 'Wahid Ahmadzai|AR|R|76|74|RFM|78',
      'Shafiq Mangal|AR|L|70|76|SLA|76', 'Basir Noori|BWL|R|34|86|LB|72', 'Hamid Wardak|BWL|R|28|83|RF|72',
      'Fazal Kakar|BWL|L|24|84|LF|72', 'Idris Amiri|BWL|R|20|80|OB|70',
    ],
  },
  {
    code: 'IRE', name: 'Ireland', c1: '#169b62', c2: '#ffffff', helmet: '#0d6a42', trouser: '#12844f', sky: 'Dublin',
    p: [
      'Cian Brennan|BAT|L|79|10|RM|80', 'Rory McAllister|BAT|R|78|15|OB|78', 'Darragh Quinlan|BAT|R|81|25|OB|80',
      'Eoin Keating|BAT|R|76|30|RM|80', 'Niall Fahy|WK|R|74|0||82', 'Conor Mulgrew|AR|R|72|70|RFM|78',
      'Sean Kavanagh|AR|L|68|72|SLA|76', 'Fionn Doherty|BWL|R|30|76|OB|72', 'Barry Hennessy|BWL|R|26|80|RF|72',
      'Cathal Moran|BWL|L|22|79|LFM|70', 'Tadhg Lynch|BWL|R|18|77|RFM|70',
    ],
  },
  {
    code: 'NED', name: 'Netherlands', c1: '#f36c21', c2: '#1e2f6e', helmet: '#1e2f6e', trouser: '#d95a14', sky: 'Amstelveen',
    p: [
      'Daan Vermeer|BAT|R|78|10|RM|80', 'Bram de Groot|BAT|L|77|15|OB|78', 'Sven Huisman|BAT|R|80|25|OB|80',
      'Thijs Bakker|BAT|R|75|30|RM|80', 'Luuk Mulder|WK|R|73|0||82', 'Jasper Kuipers|AR|R|72|70|RFM|78',
      'Ruben Smit|AR|L|67|72|SLA|76', 'Stijn de Wit|BWL|R|30|75|OB|72', 'Joost Verhoeven|BWL|R|26|79|RF|72',
      'Milan Hoekstra|BWL|L|22|78|LFM|70', 'Tim Brouwer|BWL|R|18|76|RFM|70',
    ],
  },
];

const SKIN = ['#f1c9a5', '#e0ac7e', '#c68a5d', '#a86f45', '#8d5a36', '#6b4226', '#4e2f1b', '#d9a27a'];

export const TEAMS = RAW.map((t, ti) => {
  const players = t.p.map((line, i) => {
    const [name, role, bats, bat, bowl, bowlType, field] = line.split('|');
    const b = +bat, w = +bowl;
    // stable pseudo-random cosmetics
    let h = 0; for (let k = 0; k < name.length; k++) h = (h * 31 + name.charCodeAt(k)) >>> 0;
    return {
      id: `${t.code}-${i}`, idx: i, team: t.code, name, role, bats,
      bat: b, bowl: w, bowlType: bowlType || 'RM', field: +field,
      // power: big hitters are mostly top/middle order + all-rounders
      pow: Math.min(99, Math.round(b * 0.85 + ((h >>> 3) % 15))),
      run: 70 + ((h >>> 5) % 25),
      skin: SKIN[(h >>> 7) % SKIN.length],
      num: [7, 18, 45, 1, 77, 9, 25, 63, 33, 99, 14, 8, 10, 23, 17][(h >>> 2) % 15] + (i > 6 ? i : 0) % 9,
      canBowl: w >= 45,
    };
  });
  const top6 = players.slice(0, 7).map((p) => p.bat).sort((a, b) => b - a).slice(0, 6);
  const bowlers = players.map((p) => p.bowl).sort((a, b) => b - a).slice(0, 5);
  const batR = Math.round(top6.reduce((a, b) => a + b, 0) / top6.length);
  const bowlR = Math.round(bowlers.reduce((a, b) => a + b, 0) / bowlers.length);
  return { ...t, idx: ti, players, batR, bowlR, ovr: Math.round(batR * 0.5 + bowlR * 0.5) };
});

// franchise sides and the career player are registered at runtime
const EXTRA = new Map();
export function registerTeam(t) { EXTRA.set(t.code, t); return t; }
export const teamByCode = (code) => TEAMS.find((t) => t.code === code) || EXTRA.get(code);
const PIDX = new Map();
for (const t of TEAMS) for (const p of t.players) PIDX.set(p.id, p);
export function registerPlayer(p) { PIDX.set(p.id, p); return p; }
export const playerById = (id) => PIDX.get(id);
export const ALL_PLAYERS = () => [...PIDX.values()];
export const SKINS = SKIN;
// rating used for auctions and team strength
export function playerRating(p) {
  if (p.role === 'BWL') return p.bowl;
  if (p.role === 'AR') return Math.round(Math.max(p.bat, p.bowl) * 0.6 + Math.min(p.bat, p.bowl) * 0.5);
  if (p.role === 'WK') return Math.round(p.bat * 0.9 + 8);
  return p.bat;
}
