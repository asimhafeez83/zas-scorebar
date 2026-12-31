// ZAS January 2027 - teams, squads, fixtures. Edited by Claude.
window.ZAS = {
  pinHash: "bf8afc839d696c5a6e70b96a2bc287403f7b3408a43473a8445b44d07370f65b",
  channel: "zasprm-k7q4x9",           // live link name (scorer -> overlay)
  tournament: "ZAS CRICKET 2027",
  teams: {
    green:    { name: "ZAS GREEN",    short: "GRN", color: "#22B14C", ink: "#ffffff", crest: "crest_green.png" },
    blue:     { name: "ZAS BLUE",     short: "BLU", color: "#1F6FDD", ink: "#ffffff", crest: "crest_blue.png" },
    avengers: { name: "ZAS AVENGERS", short: "AVG", color: "#F5C400", ink: "#0D1016", crest: "crest_avengers.png" },
    red:      { name: "ZAS RED",      short: "RED", color: "#DC2634", ink: "#ffffff", crest: "crest_red.png" }
  },
  squads: {
    green: ["Farman Sahil (c)", "Asim Hafeez", "Hannan Rizwan", "Omer Rashid", "Maaz MJ", "Osama Amin", "Faiz", "Anees Kashmiri", "Ihsan Khan", "Abdullah Zaidi", "Murad Ali", "Ahmad Raza", "Abdul Waheed", "Ahmed Jamal"],
    blue: ["Anwar Saleem (c)", "Shaheen", "Waseem", "Almas", "Mutahir", "Yasar", "Syed Mazhar", "Usman Azhar", "Ali Dilawar", "Usman Burak"],
    avengers: ["Sajid Hussain (c)", "Inaam", "Khawar Zafar", "Bilawal Ghafoor", "Fawad Khan", "Mahid", "Aziz", "Zeeshan", "Abdur Rahman", "Gulman", "Faisal", "Wahab Chacho", "Faisal Khan"],
    red: ["Hamdan", "Waqas", "Abdullah", "Hamza", "Hashim", "Salam", "Saad", "Salman Jan", "Faizan", "Anas", "H Bilal Khan", "Abdul Aziz", "Roman Jan"]
  },
  // photo file per player name (photos/ folder). Missing = initials badge.
  photos: {"Asim Hafeez": "ph_asim_hafeez.jpg", "Abdullah Zaidi": "ph_abdullah_zaidi.jpg", "Saud": "ph_saud.jpg", "Omer Rashid": "ph_omer_rashid.jpg", "Farman Sahil": "ph_farman_sahil.jpg", "Sajid Hussain": "ph_sajid_hussain.jpg", "Anwar Saleem": "ph_anwar_saleem.jpg"},
  fixtures: [
    { id: "M1", date: "Sat 2 Jan", time: "5:00 PM", a: "blue", b: "avengers" },
    { id: "M2", date: "Sun 3 Jan", time: "6:30 PM", a: "green", b: "red" },
    { id: "M3", date: "Sat 9 Jan", time: "5:00 PM", a: "green", b: "blue" },
    { id: "M4", date: "Sun 10 Jan", time: "6:30 PM", a: "red", b: "avengers" },
    { id: "M5", date: "Sat 16 Jan", time: "5:00 PM", a: "green", b: "avengers" },
    { id: "M6", date: "Sun 17 Jan", time: "6:30 PM", a: "blue", b: "red" }
  ]
};
// ?ch=name on any page = separate channel (tests, other grounds). ZAS.ice: relay servers for DRS, if ever needed.
(function(){try{var c=new URLSearchParams(location.search).get("ch");if(c&&/^[a-z0-9-]{3,40}$/i.test(c))window.ZAS.channel=c}catch(e){}})();
