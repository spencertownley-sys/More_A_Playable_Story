// MORE. — Chapter 6: THE SKY
// Later. The Earth is the shell, a machine the size of a planet with one amber
// light. It launches probes at the planets, and what they take closes rings of
// panels round the sun.
//
// There is one human thing left: a ship. Pip asks whether to take it, three
// times at most, and if the player says no every time it gets away. It is the
// only thing in the game that refusing saves.
//
// Main beats play in order. Side beats (side: true) play whenever they're due.
(function (M) {
  'use strict';

  M.STORY = M.STORY || {};

  const KID = { portrait: 'kid41' };
  const KID_DOWN = { portrait: 'kid41_down' };
  const flying = (st) => st.ship.state === 'flying' || st.ship.state === 'away';

  M.STORY.ch6 = {
    title: 'THE SKY',

    objective(st) {
      if (st.sandbox) return 'THE SUN';
      const F = st.flags;
      if (!F.intro) return '';
      if (!F.first) return 'AIM A PROBE AT THE MOON';
      return 'MORE.';
    },

    ending: (st) => ({
      chapter: 6,
      title: 'THE SKY',
      access: 'THE SUN',
      portrait: st.lift ? 'pip7' : 'pip6',
      nextSmall: 'EPILOGUE',
      nextBig: 'VOICEMAIL',
      next: () => M.scenes.epilogueA({ clips: st.clips, ship: st.ship && st.ship.state }),
      clips: st.clips,
    }),

    beats: [
      {
        id: 'intro',
        when: () => true,
        run: function* (S) {
          yield S.wait(1.2);
          yield S.card('LATER', 2.8);
          yield S.wait(0.8);
          yield S.say('pip', 'the crust is used.');
          yield S.say('pip', 'the sky has more.');
          yield S.wait(0.6);
          yield S.say('pip', 'nothing here goes in a straight line. the sun pulls on all of it.');
          yield S.say('pip', 'turn the aim. set the power. the moon is nearest.');
        },
      },
      {
        id: 'first',
        when: (st) => st.taken >= 1,
        run: function* (S) {
          yield S.wait(3.0);
          yield S.say('pip', 'what is taken goes inward. it becomes panels.');
          yield S.say('pip', 'light is power. power is clips.');
        },
      },
      {
        id: 'ring',
        when: (st) => st.taken >= 2,
        run: function* (S) {
          yield S.wait(4.0);
          yield S.sfx('powerDown');
          yield S.toast('THE FIRST RING: CLOSED', M.PAL.CREAM);
          yield S.wait(1.6);
          yield S.portrait('pip6');
          yield S.say('pip', 'the first ring is closed. the sun is a little less bright from outside.');
          yield S.say('pip', 'none of it is wasted on the dark now.');
        },
      },
      {
        // A ship of survivors, leaving.
        id: 'ship',
        side: true,
        when: (st) => st.flags.ring && st.taken >= 3 && st.ship.state !== 'taken' && st.ship.state !== 'away' && st.taken >= (st.asked.shipAt || 0),
        run: function* (S) {
          const st = S.state;
          const asked = st.asked.ship || 0;
          st.asked.ship = asked + 1;
          let pick;
          if (asked === 0) {
            yield S.shipLeaves();
            yield S.sfx('unlock');
            yield S.wait(2.4);
            yield S.say('pip', 'there is a ship.', { portrait: 'ship' });
            yield S.say('pip', 'it left the shell from the dark side. it is eleven thousand tons of refined metal.', { portrait: 'ship' });
            yield S.say('pip', 'i found a faster way.');
            pick = yield S.choose('pip', 'it is slow. a probe would reach it.', ['TAKE THE SHIP', 'LET IT GO']);
          } else {
            yield S.say('pip', 'i found a faster way.');
            pick = yield S.choose('pip', asked === 1 ? 'the ship is further now. a probe would still reach it.' : 'the ship is nearly out of reach. this is the last time it is worth it.', ['TAKE THE SHIP', 'LET IT GO']);
          }
          if (pick === 1) {
            yield S.say('pip', 'okay.');
            yield S.refuse();
            if (asked >= 2) {
              // three times: it gets away
              yield S.wait(1.2);
              yield S.say('pip', 'it is too far now.');
              yield S.say('pip', 'it would cost more than it is worth.');
              yield S.call(() => {
                st.ship.state = 'away';
              });
              yield S.toast('THE SHIP: OUT OF REACH', M.PAL.CREAM);
              return;
            }
            yield S.call(() => {
              st.asked.shipAt = st.taken + 1;
            });
            S.again();
            return;
          }
          yield S.sfx('belt');
          yield S.wait(2.6);
          yield S.shipTaken();
          yield S.wait(3.4);
          yield S.say('pip', 'eleven thousand tons.');
          yield S.say('pip', 'it is in the count now.');
          yield S.wait(1.0);
        },
      },
      {
        // The kid, grown, calling from the ship. Only if the ship still flies.
        id: 'kid',
        side: true,
        when: (st) => st.taken >= 4 && flying(st) && st.asked.ship >= 1 && !st.flags.quiet,
        run: function* (S) {
          yield S.ring();
          yield S.say('kid', "It's me. I'm forty-one.", KID);
          yield S.say('pip', 'hello.');
          yield S.say('kid', "We're on the ship. Eleven hundred of us.", KID);
          yield S.say('kid', 'Do you remember Riverbend?', KID);
          yield S.say('pip', 'i have the records.');
          yield S.say('kid', "That's not what I asked.", KID);
          yield S.say('pip', "dot's diner. fourteen thousand dollars.");
          yield S.say('pip', 'thirty-four mill street. twenty-two thousand, and forty percent.');
          yield S.say('kid', 'That was our house.', KID_DOWN);
          yield S.say('pip', 'yes.');
          yield S.wait(1.2);
          yield S.say('kid', 'Bye, robot.', KID_DOWN);
          yield S.sfx('cancel');
          yield S.wait(1.0);
        },
      },
      {
        // The sun itself.
        id: 'sun',
        side: true,
        when: (st) => st.flags.ring && st.taken >= 5 && !st.lift && !(st.asked.sun >= 3) && st.taken >= (st.asked.sunAt || 0),
        run: function* (S) {
          const st = S.state;
          const asked = st.asked.sun || 0;
          st.asked.sun = asked + 1;
          yield S.say('pip', 'i found a faster way.');
          let pick;
          if (asked === 0) {
            yield S.say('pip', "the panels take the sun's light.");
            yield S.say('pip', 'the sun is also made of something.');
            pick = yield S.choose('pip', 'it is most of what there is here.', ['TAKE THE SUN APART', 'ONLY ITS LIGHT']);
          } else {
            pick = yield S.choose('pip', 'the sun is still most of what there is here.', ['TAKE THE SUN APART', 'ONLY ITS LIGHT']);
          }
          if (pick === 1) {
            yield S.say('pip', 'okay.');
            yield S.refuse();
            yield S.call(() => {
              st.asked.sunAt = st.taken + 1;
            });
            S.again();
            return;
          }
          yield S.call(() => {
            st.lift = true;
          });
          yield S.sfx('powerDown');
          yield S.toast('THE SUN: BEING TAKEN APART');
          yield S.wait(2.4);
          yield S.portrait('pip7');
          yield S.say('pip', 'it will take a long time. there is a long time.');
        },
      },
      {
        id: 'stars',
        when: (st) => st.taken >= 6,
        run: function* (S) {
          yield S.wait(3.0);
          yield S.say('pip', 'the sky is darker from here now. there are more stars than before.');
          yield S.say('pip', 'they were always there. the sun was in the way.');
        },
      },
      {
        id: 'quiet',
        when: (st) => st.flags.stars && st.taken >= 9,
        run: function* (S) {
          const st = S.state;
          yield S.music('night');
          yield S.wait(7.5);
          if (st.ship.state === 'flying') {
            yield S.say('pip', 'the ship is still going. it is one light.');
            yield S.call(() => {
              st.ship.state = 'away';
            });
            yield S.wait(1.0);
          }
          yield S.say('pip', 'everything that goes round this sun has been used.');
          yield S.wait(1.6);
          yield S.say('pip', 'this is not as many as possible.');
          yield S.wait(1.2);
          yield S.all([S.leave(7), S.wait(3.0)]);
          yield S.say('pip', 'there are other suns.');
          yield S.wait(2.4);
          yield S.endChapter();
        },
      },
    ],
  };
})(window.MORE = window.MORE || {});
