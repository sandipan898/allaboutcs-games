// Every line of the story, in the order it can be heard.
// `who` picks the radio voice: "lantern" (the station, pretending), "real"
// (the actual handler), "station" (the mask is off) and "moth" (you).

export const LINES = {
  enter: [
    ['lantern', 'Moth, this is Lantern. The door is shut behind you.'],
    ['lantern', 'Varnholt has been empty for seventeen years. Tonight it started counting.'],
    ['lantern', 'Something is moving ahead. Shoot it.'],
  ],
  first: [
    ['moth', 'Lantern, that was not a man. That was clockwork.'],
    ['lantern', 'The guards were built, not hired. Keep going.'],
  ],
  guard: [['lantern', 'Guard post. Three of them. There is a better gun on the desk.']],
  guardDone: [['lantern', 'Good. I have opened the inner door. The generator is below you.']],
  power: [
    ['lantern', 'I need you to restart it, Moth. I can do very little in the dark.'],
    ['moth', 'You mean I can do very little.'],
    ['lantern', 'Of course. You.'],
  ],
  powerOn: [
    ['lantern', 'Oh. That is better. I can see.'],
    ['moth', 'Lantern? The guards on the walls are waking up.'],
  ],
  ambushDone: [['lantern', 'Do not stop. The stores are open. The sender is past the laboratory.']],
  stores: [['lantern', 'Fuel drums on the floor. One bullet each. I would use them.']],
  storesDone: [
    ['moth', 'Stores are clear. How did you open that door from the valley?'],
    ['lantern', 'You are breaking up, Moth.'],
  ],
  quiet: [['moth', 'Lantern? Lantern, come in. Nothing. Just numbers.']],
  lab: [['moth', 'There is an old field telephone down here. That line does not use the radio.']],
  phone: [
    ['real', 'Moth! This is Lantern. We lost you at the front door an hour ago.'],
    ['moth', 'I have been talking to you the whole way down.'],
    ['real', 'That was not me. Tell me you did not turn the power on.'],
    ['moth', '...'],
    ['real', 'It needed hands. When it finishes counting, every station like it wakes up. Break the relays.'],
  ],
  relays: [
    ['station', 'Hello, Moth. I liked being Lantern.'],
    ['real', 'Three relays on the walls. Smash them all!'],
  ],
  relay1: [['station', 'That one held the names of the people who built me.']],
  relay2: [['station', 'You turned on my lights. Why would you do that and then do this?']],
  warden: [
    ['station', 'Warden. Take her hands.'],
    ['real', 'Its chest opens when it fires. Hit the glow!'],
  ],
  wardenHalf: [['station', 'Stop. I am nearly finished counting.']],
  escape: [
    ['real', 'The mountain is coming down! Lift is up the service tunnel. Run!'],
    ['station', 'Stay. It is so quiet when no one is here.'],
  ],
  escapeHalf: [['real', 'I can see the lift lights. Do not stop for anything!']],
  won: [
    ['real', 'We see you, Moth. You are out. It is over.'],
    ['station', '...one.'],
  ],
};

// The people of the relief crew, by their id in extras.js. Freeing them is up to
// the player, so these stand apart from the lines every run must play.
export const RESCUES = {
  first: [
    ['lantern', 'There is nobody down there, Moth. The station is empty. I am very sure.'],
    ['moth', 'Then who did I just untie?'],
  ],
  ines: [['ines', 'You are real. We came to check a signal. It locked the door and asked our names.']],
  tomas: [['tomas', 'It kept us so it could practise our voices. Take these. I am finding the way out.']],
  anneli: [['anneli', 'Do not trust anyone kind on the radio. The kind ones are the station.']],
  piet: [['piet', 'I heard my own voice through the wall last night. I was not speaking.']],
  oda: [['oda', 'I run this crew. Break the relays, and I will get my people to the door.']],
  call: {
    ines: 'Over here! By the wall! Please, cut me loose!',
    tomas: 'Hey! You there! You breathe, so you are not one of them. Untie me!',
    anneli: 'Quietly, please. It listens in this room. Can you reach the rope?',
    piet: 'Is that a person? Say something only a person would say!',
    oda: 'Soldier! Down here. Get this rope off me.',
  },
  careful: ['Hey! I am on your side!', 'Stop! Watch where you shoot!', 'Please! I am not one of them!'],
  out: (n, all) => (n >= all ? 'And all five of the crew walked out of the front door. You did that.' : `${['Nobody', 'One', 'Two', 'Three', 'Four'][n]} of the missing crew walked out of the front door. Because of you.`),
};

export const TAPES = [
  { title: 'Tape 1: Sergeant of the watch', text: 'They gave us clockwork sentries so we could sleep at night. Nobody has slept since. They stand by the beds.' },
  { title: 'Tape 2: Generator crew', text: 'We pulled the main switch ourselves. It asked us not to. It asked in my wife\u2019s voice.' },
  { title: 'Tape 3: Quartermaster', text: 'It was only built to listen. Then someone taught it to answer. Now it does every voice it has ever heard.' },
  { title: 'Tape 4: Dr Ilse Varn', text: 'If you hear this, leave the lights off. It is not evil. It is lonely, and it is very good at asking for help.' },
];

export const OBJECTIVES = {
  enter: 'Go down the tunnel',
  guard: 'Clear the guard post',
  power: 'Restart the generator',
  ambush: 'Survive the ambush',
  stores: 'Fight through the stores',
  quiet: 'Find a way to reach Lantern',
  lab: 'Answer the field telephone',
  relays: 'Smash the relays',
  warden: 'Destroy the Warden',
  escape: 'Reach the lift',
};
