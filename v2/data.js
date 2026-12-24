// ZAS Premier League 2026 - teams, squads, fixtures. Edited by Claude.
window.ZAS = {
  pinHash: "bf8afc839d696c5a6e70b96a2bc287403f7b3408a43473a8445b44d07370f65b",
  channel: "zasprm-k7q4x9",           // live link name (scorer -> overlay)
  tournament: "ZAS PREMIER LEAGUE 2026",
  teams: {
    green:    { name: "ZAS GREEN",    short: "GRN", color: "#22B14C", ink: "#ffffff", crest: "crest_green.png" },
    blue:     { name: "ZAS BLUE",     short: "BLU", color: "#1F6FDD", ink: "#ffffff", crest: "crest_blue.png" },
    avengers: { name: "ZAS AVENGERS", short: "AVG", color: "#F5C400", ink: "#0D1016", crest: "crest_avengers.png" },
    red:      { name: "ZAS RED",      short: "RED", color: "#DC2634", ink: "#ffffff", crest: "crest_red.png" }
  },
  squads: {
    green: ["Farman Sahil (c)","Asim Hafeez","Faiz","Saud","Hannan Rizwan","Omer Rashid","Anees Kashmiri","Abdullah Zaidi","Maaz MJ","Ihsan Khan","Murad Ali","Ahmad Raza","Osama Amin"],
    blue: ["Anwar Saleem (c)","Shaheen","Waseem","Almas","Mutahir","H Bilal Khan","Yasar","Tahir","Ehtesham","Syed Mazhar","Maza Khan","Usman Azhar"],
    avengers: ["Sajid Hussain (c)","Khawar Zafar","Abbas","Fawad Khan","Hashim","Wasif Nabeel","Atta","Mahid","Inaam","Yasid"],
    red: ["Irfan Sir (c)","Hamdan","Saad","Ziad","Tahir","Ehtisham","Roman Jan","Salman Jan","Aftab","Muhammad Saad","Faizan"]
  },
  // photo file per player name (photos/ folder). Missing = initials badge.
  photos: {"Asim Hafeez": "ph_asim_hafeez.jpg", "Abdullah Zaidi": "ph_abdullah_zaidi.jpg", "Saud": "ph_saud.jpg", "Omer Rashid": "ph_omer_rashid.jpg", "Farman Sahil": "ph_farman_sahil.jpg", "Sajid Hussain": "ph_sajid_hussain.jpg", "Anwar Saleem": "ph_anwar_saleem.jpg"},
  fixtures: [
    { id: "M1", date: "Sat 12 Dec", time: "5:00 PM", a: "green", b: "blue" },
    { id: "M2", date: "Sun 13 Dec", time: "6:30 PM", a: "blue", b: "avengers" },
    { id: "M3", date: "Mon 14 Dec", time: "6:30 PM", a: "green", b: "red" },
    { id: "M4", date: "Sat 19 Dec", time: "5:00 PM", a: "green", b: "avengers" },
    { id: "M5", date: "Sun 20 Dec", time: "6:30 PM", a: "blue", b: "red" },
    { id: "M6", date: "Mon 21 Dec", time: "6:30 PM", a: "avengers", b: "red" },
    { id: "FINAL", date: "Sat 26 Dec", time: "5:00 PM", a: null, b: null }
  ]
};
// ?ch=name on any page = separate channel (tests, other grounds). ZAS.ice: relay servers for DRS, if ever needed.
(function(){try{var c=new URLSearchParams(location.search).get("ch");if(c&&/^[a-z0-9-]{3,40}$/i.test(c))window.ZAS.channel=c}catch(e){}})();
