// Reading and listening tasks for B1-C2. Together with the existing banks, every level now has at
// least two Transactional, two Interactional and two Evaluative tasks per skill, so both sub-bands
// (x.1 and x.2) can be reached with distinct tasks (CLAUDE.md, section 3.D).
//
// Formats match tasks.ts: reading questions are mc / yesno / short (short answers match whole words,
// so `accept` options stay one key word or number); listening scripts are "Speaker: text" lines, and
// every [word] becomes a gap that must be typed exactly (single words only).

export const ADVANCED_RL = {
  reading: {
    B1: [
      {
        id: 'r-b1-gym',
        fn: 'transactional',
        theme: 'Daily life',
        title: 'FitLife Sports Center: Member Information',
        text: `Thank you for joining FitLife! Please read this information carefully, as it explains how to get the most out of your membership.

Opening hours: The center is open from 6 a.m. to 11 p.m. on weekdays and from 8 a.m. to 8 p.m. on weekends. The pool closes one hour earlier than the rest of the building.

Classes: Yoga, spinning and boxing classes are included in the Gold membership. Silver members can join classes for 5 dollars each. You must book a place through the FitLife app at least two hours before the class starts. If you can't come, please cancel your booking so that someone else can take your place. Members who miss three classes in a month without canceling will not be able to book for two weeks.

Freezing your membership: If you are traveling or injured, you can freeze your membership for up to two months a year. Just speak to a member of staff at reception.

Canceling: To cancel, you need to give one month's notice in writing. Unfortunately, we cannot accept cancellations by phone.`,
        questions: [
          { id: 1, type: 'mc', q: 'When does the pool close on weekdays?', options: ['at 11 p.m.', 'at 10 p.m.', 'at 8 p.m.'], answer: 1 },
          { id: 2, type: 'short', q: 'How must members book a place in a class?', accept: [['app']] },
          { id: 3, type: 'mc', q: 'What happens if a member misses three classes in a month without canceling?', options: ['They pay a fine.', 'They cannot book classes for two weeks.', 'They lose their membership.'], answer: 1 },
          { id: 4, type: 'yesno', q: 'Can you cancel your membership by phone?', answer: 'no' },
          { id: 5, type: 'mc', q: 'What does "freeze your membership" mean here?', options: ['stop it for a short time', 'end it forever', 'change it to Gold'], answer: 0 },
        ],
        vocab: [
          { word: 'book a place', cefr: 'B1', meaning: 'reserve a spot in advance', example: 'Book a place through the app.', alternative: 'reserve a spot, secure a place (B2)' },
          { word: 'freeze', cefr: 'B1', meaning: 'stop something for a time without ending it', example: 'You can freeze your membership for two months.', alternative: 'suspend (B2)' },
          { word: 'give notice', cefr: 'B1', meaning: 'tell someone officially that you will end something', example: 'You need to give one month\'s notice.', alternative: 'serve notice (C1)' },
        ],
      },
      {
        id: 'r-b1-ferry',
        fn: 'transactional',
        theme: 'Travel',
        title: 'Island Ferries: Summer Timetable Changes',
        text: `From 1 June to 15 September, ferries to the Princes' Islands will run more often. The first boat will leave Kabataş at 6:50 a.m. instead of 7:30 a.m., and there will be an extra evening service at 9:15 p.m. on Fridays and Saturdays.

Please note that the Bostancı pier is being repaired this summer. While the work continues, boats that usually stop at Bostancı will leave from Kartal instead. A free shuttle bus runs between the two piers every twenty minutes.

Bicycles are allowed on all ferries except the 8:00 a.m. and 6:00 p.m. services, which are usually very crowded. Passengers with bicycles should wait at the back of the line and get on last.

You can pay with an Istanbulkart or buy a single ticket at the pier. Tickets bought online cannot be refunded, but you can change the date of your trip once for free, up to 24 hours before you travel.

If you have any questions, please ask our staff at the pier. We wish you a pleasant summer on the islands!`,
        questions: [
          { id: 1, type: 'mc', q: 'What time will the first summer ferry leave Kabataş?', options: ['6:50 a.m.', '7:30 a.m.', '9:15 a.m.'], answer: 0 },
          { id: 2, type: 'short', q: 'Where will boats leave from instead of Bostancı?', accept: [['kartal']] },
          { id: 3, type: 'yesno', q: 'Can you take a bicycle on the 6:00 p.m. ferry?', answer: 'no' },
          { id: 4, type: 'mc', q: 'What can you do with a ticket you bought online?', options: ['get your money back', 'change the date once for free', 'use it on any day'], answer: 1 },
          { id: 5, type: 'mc', q: 'Why are bicycles not allowed on two of the services?', options: ['They are very crowded.', 'They are too fast.', 'The pier is being repaired.'], answer: 0 },
        ],
        vocab: [
          { word: 'instead of', cefr: 'B1', meaning: 'in the place of something else', example: 'Boats will leave from Kartal instead of Bostancı.', alternative: 'in place of (B2)' },
          { word: 'be allowed', cefr: 'B1', meaning: 'have permission', example: 'Bicycles are allowed on most ferries.', alternative: 'be permitted (B2)' },
          { word: 'refund', cefr: 'B1', meaning: 'give money back to a customer', example: 'Online tickets cannot be refunded.', alternative: 'reimburse (C1)' },
        ],
      },
      {
        id: 'r-b1-earlyaccess',
        fn: 'evaluative',
        theme: 'Gaming',
        title: 'Early Access Games: Worth Your Money?',
        text: `Last month I paid twelve dollars for an "early access" game called Star Farm. Early access means you buy a game before it is finished and play it while the developers are still working on it. So, is it a good idea? After trying several of these games, I have mixed feelings.

On the positive side, early access games are usually cheaper than the final version. You can also send your ideas to the developers, and sometimes they actually use them. In Star Farm, players asked for a night mode, and it appeared two weeks later. That made me feel like part of the team.

On the other hand, you are paying for something that might never be finished. A friend of mine bought a racing game three years ago, and it still has only two tracks. Some games also have annoying bugs that can delete your progress.

In my opinion, early access is worth it only if you choose carefully. Read recent reviews, check how often the game is updated, and never pay more than you would be happy to lose. If a game hasn't been updated for six months, stay away from it.`,
        questions: [
          { id: 1, type: 'mc', q: 'What is an early access game?', options: ['a game you can play for free', 'a game you buy before it is finished', 'a very old game'], answer: 1 },
          { id: 2, type: 'mc', q: 'Why did the writer feel "like part of the team"?', options: ['The developers added an idea from players.', 'He worked for the company.', 'He played with his friends.'], answer: 0 },
          { id: 3, type: 'short', q: "How many tracks does his friend's racing game have?", accept: [['two', '2']] },
          { id: 4, type: 'mc', q: 'What does "stay away from it" mean?', options: ['buy it quickly', 'avoid it', 'play it slowly'], answer: 1 },
          { id: 5, type: 'mc', q: "What is the writer's overall opinion?", options: ['Early access is always a bad idea.', 'It can be worth it if you choose carefully.', 'It is better than buying finished games.'], answer: 1 },
        ],
        vocab: [
          { word: 'mixed feelings', cefr: 'B1', meaning: 'both positive and negative feelings', example: 'I have mixed feelings about early access.', alternative: 'be ambivalent (C1)' },
          { word: 'on the other hand', cefr: 'B1', meaning: 'used to give the opposite point', example: 'On the other hand, it might never be finished.', alternative: 'conversely (C1)' },
          { word: 'worth it', cefr: 'B1', meaning: 'good enough to justify the cost or effort', example: 'Early access is worth it only if you choose carefully.', alternative: 'pay off (B2)' },
        ],
      },
    ],
    B2: [
      {
        id: 'r-b2-coworking',
        fn: 'transactional',
        theme: 'Tech',
        title: 'Hive Coworking: Membership Terms at a Glance',
        text: `Welcome to Hive. The following terms apply to all Flex and Resident members. By activating your access card, you agree to them, so please take a few minutes to read them.

Desks and meeting rooms. Flex members may use any free desk on the first floor, whereas Resident members have a fixed desk on the second floor that is reserved for them at all times. Meeting rooms can be booked through the Hive portal for up to three hours per day. Bookings that are not used within fifteen minutes of the start time are released automatically, and repeated no-shows may lead to booking privileges being suspended.

Guests. Members are welcome to bring up to two guests per day, provided that they are registered at reception on arrival. Guests may not use the phone booths, which are reserved for members only.

Payment and cancellation. Fees are charged on the first day of each month. If you wish to cancel, you must notify us in writing at least thirty days before your next billing date; otherwise, you will be charged for the following month. Deposits are returned within ten working days once your access card has been handed back.

Conduct. While we encourage a friendly atmosphere, calls should be taken in the phone booths or the lounge rather than at the desks. Members who repeatedly ignore this rule may be asked to leave without a refund.`,
        questions: [
          { id: 1, type: 'mc', q: 'What is the main difference between Flex and Resident members?', options: ['Residents pay less.', 'Residents have a desk reserved for them.', 'Flex members can use the phone booths.', 'Flex members can bring more guests.'], answer: 1 },
          { id: 2, type: 'mc', q: "What happens if you don't use a meeting room booking within fifteen minutes?", options: ['You are charged double.', 'The room becomes available to others.', 'Your membership is canceled.', 'Reception calls you.'], answer: 1 },
          { id: 3, type: 'yesno', q: 'Can a guest use the phone booths?', answer: 'no' },
          { id: 4, type: 'short', q: 'How many days before the billing date must you cancel in writing?', accept: [['thirty', '30']] },
          { id: 5, type: 'mc', q: 'In "provided that they are registered", "provided that" means…', options: ['only if', 'even though', 'because', 'so that'], answer: 0 },
        ],
        vocab: [
          { word: 'provided that', cefr: 'B2', meaning: 'only if a condition is met', example: 'Guests are welcome, provided that they register.', alternative: 'on condition that (C1)' },
          { word: 'whereas', cefr: 'B2', meaning: 'used to compare two different facts', example: 'Flex members use any desk, whereas Residents have a fixed one.', alternative: 'while, by contrast (C1)' },
          { word: 'suspend', cefr: 'B2', meaning: 'stop something for a period, often as a penalty', example: 'Repeated no-shows may lead to privileges being suspended.', alternative: 'revoke (C1, permanently)' },
        ],
      },
      {
        id: 'r-b2-insurance',
        fn: 'transactional',
        theme: 'Travel',
        title: 'Lost Luggage? How to Make a Claim',
        text: `If your suitcase does not arrive at your destination, the steps you take in the first few hours can make the difference between a quick payout and a rejected claim. Here is what our policyholders need to know.

First, report the loss to the airline before you leave the airport. Ask for a Property Irregularity Report, or PIR, which contains a reference number. Without this document, we are unable to process your claim, however strong your case may be.

Second, keep every receipt. If your bag is delayed for more than twelve hours, your policy covers essential items such as toiletries and a change of clothes, up to 150 dollars per day. Luxury purchases, however, will not be refunded, even if they replace something that was in your suitcase.

Third, contact us within 28 days of your return. Claims can be submitted online or through our app, and you will need to upload your PIR, your boarding pass and your receipts. If the airline has already paid you something, you must tell us; we will only cover the difference.

Finally, bear in mind that cash, jewelry and laptops are not covered if they were packed in checked baggage. Keep them in your hand luggage instead.

Most claims are settled within fifteen working days. If you disagree with our decision, you have the right to ask for a review.`,
        questions: [
          { id: 1, type: 'mc', q: 'Why is the PIR so important?', options: ['It proves you paid for your flight.', 'Without it, the claim cannot be processed.', 'It gives you a free flight.', 'It replaces your passport.'], answer: 1 },
          { id: 2, type: 'short', q: 'After how many hours of delay does the policy cover essential items?', accept: [['twelve', '12']] },
          { id: 3, type: 'mc', q: 'Which purchase would probably NOT be refunded?', options: ['a toothbrush', 'a clean shirt', 'an expensive designer jacket', 'shampoo'], answer: 2 },
          { id: 4, type: 'mc', q: 'The airline pays you 100 dollars and your loss is 300 dollars. How much will the insurer pay?', options: ['300 dollars', '200 dollars', '100 dollars', 'nothing'], answer: 1 },
          { id: 5, type: 'mc', q: 'What does "bear in mind" mean?', options: ['forget', 'remember and consider', 'complain about', 'write down'], answer: 1 },
        ],
        vocab: [
          { word: 'make a claim', cefr: 'B2', meaning: 'officially ask an insurer for money', example: 'You must make a claim within 28 days.', alternative: 'file a claim (AmE), lodge a claim (C1)' },
          { word: 'bear in mind', cefr: 'B2', meaning: 'remember and consider something', example: 'Bear in mind that cash is not covered.', alternative: 'take into account (B2)' },
          { word: 'settle', cefr: 'B2', meaning: 'finish dealing with a claim by paying it', example: 'Most claims are settled within fifteen days.', alternative: 'resolve (B2)' },
        ],
      },
      {
        id: 'r-b2-teacher',
        fn: 'interactional',
        theme: 'Culture',
        title: 'The Letter I Finally Sent',
        text: `For years I had been meaning to write to Mrs. Yılmaz, my English teacher at secondary school in Trabzon. Every time I sat down to do it, though, I found an excuse. She probably wouldn't remember me, I told myself, and anyway, what would I say?

I was not an easy student. I was shy in class, my pronunciation was terrible, and I hated making mistakes so much that I would rather say nothing at all. Mrs. Yılmaz never forced me to speak. Instead, she lent me detective novels from her own shelf and asked me to tell her, in English, who I thought the murderer was. Somehow, arguing about fictional crimes made me forget to be afraid.

Today I work as a translator, and last spring, after a former classmate gave me her address, I finally wrote the letter. I thanked her for the books and for her patience, and I admitted that I still had one of her novels.

Her reply arrived three weeks later. To my surprise, she remembered me perfectly, though not quite the way I remembered myself. "You were the boy who refused to accept that the butler did it," she wrote. "I always knew you'd end up working with words." She told me to keep the book.

If I had waited any longer, I might never have read those words. We are meeting for tea next month, and this time I'm bringing her a novel.`,
        questions: [
          { id: 1, type: 'mc', q: 'Why did the writer put off writing the letter for years?', options: ['He was too busy with work.', 'He thought she would not remember him.', 'He had lost her address.', 'He was angry with her.'], answer: 1 },
          { id: 2, type: 'mc', q: 'How did Mrs. Yılmaz help him overcome his fear of speaking?', options: ['She made him read aloud every day.', 'She got him to discuss detective novels.', 'She gave him extra grammar lessons.', 'She let him write instead of speak.'], answer: 1 },
          { id: 3, type: 'mc', q: 'What does her comment about "the butler" suggest about him as a student?', options: ['He was quiet and accepted everything.', 'He liked to argue for his own ideas.', 'He never finished books.', 'He wanted to be a detective.'], answer: 1 },
          { id: 4, type: 'short', q: "What is the writer's job now?", accept: [['translator']] },
          { id: 5, type: 'mc', q: 'The overall tone of the text is…', options: ['bitter', 'warm and grateful', 'formal and distant', 'mocking'], answer: 1 },
        ],
        vocab: [
          { word: 'be meaning to', cefr: 'B2', meaning: 'have intended to do something for a while', example: 'I had been meaning to write to her for years.', alternative: 'have long intended to (C1)' },
          { word: 'end up', cefr: 'B2', meaning: 'finally be in a situation, often unplanned', example: 'I always knew you\'d end up working with words.', alternative: 'wind up (informal)' },
          { word: 'to my surprise', cefr: 'B2', meaning: 'used when something is unexpected', example: 'To my surprise, she remembered me perfectly.', alternative: 'much to my astonishment (C1)' },
        ],
      },
      {
        id: 'r-b2-guild',
        fn: 'interactional',
        theme: 'Gaming',
        title: 'Forty Strangers and a Dragon',
        text: `When I joined an online guild at nineteen, my parents were convinced I was wasting my time. To be fair, so was I. A guild, for anyone who has never played, is a team of players who work together to defeat the toughest monsters in a game. Ours had about forty members, scattered across eight countries and at least five time zones.

At first, the conversations were purely tactical: who would heal, who would attack, and who had forgotten to repair their armor again. Gradually, though, the chat channel turned into something else. People talked about job interviews, breakups and sick pets. When I was panicking about my university exams, a quiet member called Owl stayed online until three in the morning to help me with statistics, even though it was nearly dawn where she lived.

It wasn't always peaceful. When our leader stepped down, an argument over who should replace him nearly split the guild in two, and several people left for good. Looking back, though, even that taught me something about compromise that no classroom ever had.

Last summer, twelve of us finally met in person in Ankara. I had expected it to feel awkward, but within ten minutes we were laughing as if we had known each other for years, which, in a sense, we had. Owl, whose real name turned out to be Nadia, is getting married in Lisbon next spring. Half the guild is going, and none of us will be bringing swords.`,
        questions: [
          { id: 1, type: 'mc', q: 'How did the writer feel about the guild at first?', options: ['He was sure it was a great idea.', 'He also suspected it was a waste of time.', 'He was afraid of the other players.', 'He did not want to join.'], answer: 1 },
          { id: 2, type: 'mc', q: 'How did the conversations in the guild change?', options: ['They became more personal.', 'They became more technical.', 'They stopped completely.', 'They moved to email.'], answer: 0 },
          { id: 3, type: 'mc', q: 'What does the story about Owl show?', options: ['She was the best player.', 'Online friends can offer real support.', 'Statistics is easy.', 'She lived in the same city.'], answer: 1 },
          { id: 4, type: 'short', q: 'In which city did twelve members meet?', accept: [['ankara']] },
          { id: 5, type: 'mc', q: 'What does "split the guild in two" mean here?', options: ['divide it into opposing groups', 'make it twice as big', 'close it forever', 'move it to another game'], answer: 0 },
        ],
        vocab: [
          { word: 'scattered', cefr: 'B2', meaning: 'spread over a wide area', example: 'Members were scattered across eight countries.', alternative: 'dispersed (C1)' },
          { word: 'step down', cefr: 'B2', meaning: 'leave an important position', example: 'Our leader stepped down last year.', alternative: 'resign, relinquish a post (C1)' },
          { word: 'for good', cefr: 'B2', meaning: 'permanently', example: 'Several people left for good.', alternative: 'once and for all (B2)' },
        ],
      },
    ],
    C1: [
      {
        id: 'r-c1-tenancy',
        fn: 'transactional',
        theme: 'Daily life',
        title: 'Before You Sign: Your Tenancy Agreement Explained',
        text: `Signing a tenancy agreement is, for most people, an exercise in skimming. Pages of dense clauses are initialed in a hurry, usually while the landlord is hovering nearby with a pen. Yet it is precisely those overlooked clauses that tend to resurface when a dispute arises. Below, we set out the points that deserve your full attention.

The deposit. Under no circumstances should you hand over a deposit without a written receipt stating the amount and the conditions for its return. Ask for the property's condition to be documented, ideally with dated photographs, before you move in. What protects you at the end of a tenancy is not your memory of a scratch-free floor, but evidence of it.

Repairs. Most agreements make the landlord responsible for structural repairs and major appliances, while tenants are expected to deal with minor wear and tear. Be wary of vague phrases such as "reasonable maintenance", which can be stretched to cover almost anything. Should a clause seem ambiguous, ask for it to be clarified in writing before signing, not after the boiler breaks down.

Rent increases. Check how, and how often, the rent may be raised. A clause linking increases to the official inflation rate is generally fairer than one that leaves the amount to the landlord's discretion.

Ending the tenancy. Only once you know the notice period and any penalties for leaving early can you plan your next move with confidence. Some contracts include a "break clause" that allows either party to end the agreement after a fixed period, typically six months.

Finally, never assume that a verbal promise carries any weight. If the landlord agrees to repaint the bedroom or replace the fridge, get it added to the contract. A friendly handshake is a pleasant way to seal a deal; it is a poor substitute for a signature.`,
        questions: [
          { id: 1, type: 'mc', q: 'According to the text, why do overlooked clauses matter?', options: ['They are usually illegal.', 'They often become relevant when a dispute arises.', 'They lower the rent.', 'Landlords tend to forget them.'], answer: 1 },
          { id: 2, type: 'mc', q: 'What is the most reliable protection if the deposit is disputed?', options: ['your memory of the flat', 'dated evidence of its condition', 'a friendly landlord', 'a verbal promise'], answer: 1 },
          { id: 3, type: 'mc', q: 'Why does the writer warn about the phrase "reasonable maintenance"?', options: ['It is too specific.', 'It can be interpreted very broadly.', 'It is not legally binding.', 'It refers only to gardens.'], answer: 1 },
          { id: 4, type: 'short', q: 'After how many months can a typical break clause be used?', accept: [['six', '6']] },
          { id: 5, type: 'mc', q: 'The final sentence suggests that…', options: ['handshakes are rude', 'informal agreements should be put in writing', 'signatures are unnecessary', 'tenants should avoid friendly landlords'], answer: 1 },
        ],
        vocab: [
          { word: 'under no circumstances', cefr: 'C1', meaning: 'never, in any situation (with inversion)', example: 'Under no circumstances should you pay without a receipt.', alternative: 'on no account (C1)' },
          { word: 'at someone\'s discretion', cefr: 'C1', meaning: 'decided freely by that person', example: 'The amount is left to the landlord\'s discretion.', alternative: 'as someone sees fit (C1)' },
          { word: 'carry weight', cefr: 'C1', meaning: 'be important or influential', example: 'A verbal promise carries little weight.', alternative: 'hold sway (C2)' },
        ],
      },
      {
        id: 'r-c1-residency',
        fn: 'transactional',
        theme: 'Culture',
        title: 'Call for Applications: Bosphorus Translation Residency',
        text: `The Bosphorus Translation House invites applications for its spring residency, which offers four literary translators a six-week stay in Istanbul to work on a book-length project from or into Turkish. The residency runs from 3 March to 14 April.

What the residency provides. Each resident receives a private studio in our building in Kuzguncuk, a weekly stipend of 400 dollars and a contribution of up to 600 dollars toward travel costs. Not only will residents have uninterrupted time to work, but they will also take part in two public readings and a series of informal workshops with Turkish authors and publishers.

Who may apply. Applicants must have published at least one full-length literary translation, or two shorter works in recognized journals. Translators at an earlier stage of their careers are nonetheless encouraged to apply for our mentorship strand, which pairs each participant with an experienced translator.

What to submit. Applications should include a project description of no more than 800 words, a ten-page sample translation accompanied by the original text, a short résumé, and written confirmation that the rights holder has no objection to the project. It is this last document that applicants most often forget, and incomplete applications cannot be considered, however promising the project may be.

How we decide. What the selection panel looks for, above all, is a clear sense of why this particular book deserves a new readership now. Polished prose alone will not carry an application; the panel wants to understand the translator's relationship with the text and the challenges it presents.

Applications close at midnight on 10 November. Shortlisted candidates will be invited to a brief online interview in early December, and all applicants will be notified of the outcome by 20 December. Regrettably, we are unable to provide individual feedback on unsuccessful applications.`,
        questions: [
          { id: 1, type: 'mc', q: 'How long is the residency?', options: ['four weeks', 'six weeks', 'eight weeks', 'three months'], answer: 1 },
          { id: 2, type: 'mc', q: 'Which document do applicants most often forget?', options: ['the résumé', 'the sample translation', "the rights holder's confirmation", 'the project description'], answer: 2 },
          { id: 3, type: 'mc', q: 'What does "Polished prose alone will not carry an application" mean?', options: ['Good writing is not enough by itself.', 'Applications must be short.', 'The panel dislikes polished writing.', 'Only prose translations are accepted.'], answer: 0 },
          { id: 4, type: 'short', q: 'In which neighborhood is the Translation House?', accept: [['kuzguncuk']] },
          { id: 5, type: 'yesno', q: 'Will unsuccessful applicants receive personal feedback?', answer: 'no' },
        ],
        vocab: [
          { word: 'not only … but also', cefr: 'C1', meaning: 'adds a second point; with inversion when it starts a sentence', example: 'Not only will residents have time to work, but they will also give readings.', alternative: 'besides …, also (B2)' },
          { word: 'stipend', cefr: 'C1', meaning: 'a fixed regular sum paid to support someone', example: 'Each resident receives a weekly stipend.', alternative: 'allowance (B2)' },
          { word: 'shortlisted', cefr: 'C1', meaning: 'chosen for the final group of candidates', example: 'Shortlisted candidates will be interviewed.', alternative: 'make the cut (informal)' },
        ],
      },
      {
        id: 'r-c1-workshop',
        fn: 'interactional',
        theme: 'Culture',
        title: "My Grandfather's Workshop",
        text: `My grandfather repaired clocks in a narrow workshop off İstiklal Avenue for forty-three years. As a child, I was allowed in on Saturdays, on the strict understanding that I would touch nothing and ask no more than three questions an hour. I broke both rules within minutes, every single week.

What I remember most is not the clocks themselves but the silence around them. Customers would come in flustered, apologizing for a watch they had dropped or overwound, and something about the steady ticking seemed to take the wind out of their sails. My grandfather rarely said much. He would turn the watch over in his hands, raise an eyebrow, and name a day. It was this economy of words, I later realized, that people trusted.

Only when I was much older did I understand how precarious the business had been. Cheap digital watches had flooded the market in the eighties, and for years he scraped by on a handful of loyal customers and the occasional antique collector. He never mentioned it, and it would not have occurred to any of us to ask. If money was tight, the only sign was that he started taking his tea without sugar.

When he finally closed the shop, he gave me a pocket watch that had never worked. "Some things you keep because they're broken," he said, which I took at the time for one of his riddles. It wasn't until years later, sorting through his papers, that I found the receipt: he had bought it the week I was born.

I've since had it repaired. It keeps perfect time, though I sometimes catch myself wishing I'd left it exactly as he gave it to me.`,
        questions: [
          { id: 1, type: 'mc', q: 'What were the rules for the writer as a child?', options: ['Arrive early and clean up.', 'Touch nothing and ask few questions.', 'Stay completely silent.', 'Help the customers.'], answer: 1 },
          { id: 2, type: 'mc', q: 'Here, "take the wind out of their sails" means the ticking…', options: ['annoyed the customers', 'calmed them down', 'made them leave', 'made them argue'], answer: 1 },
          { id: 3, type: 'mc', q: 'What does the detail about tea without sugar suggest?', options: ['He was trying to be healthier.', 'It was a quiet sign of money problems.', 'He disliked sweet things.', 'He was angry with his customers.'], answer: 1 },
          { id: 4, type: 'short', q: 'He bought the pocket watch the week the writer was… (one word)', accept: [['born']] },
          { id: 5, type: 'mc', q: 'The tone of the final paragraph is best described as…', options: ['triumphant', 'bittersweet', 'indifferent', 'sarcastic'], answer: 1 },
        ],
        vocab: [
          { word: 'take the wind out of someone\'s sails', cefr: 'C1', meaning: 'make someone suddenly less upset or confident', example: 'The ticking took the wind out of their sails.', alternative: 'deflate someone (C1)' },
          { word: 'scrape by', cefr: 'C1', meaning: 'just manage to survive with little money', example: 'For years he scraped by on a few loyal customers.', alternative: 'make ends meet (B2)' },
          { word: 'catch yourself doing', cefr: 'C1', meaning: 'suddenly notice what you are doing', example: 'I catch myself wishing I had left it broken.', alternative: 'find yourself doing (B2)' },
        ],
      },
      {
        id: 'r-c1-reunion',
        fn: 'interactional',
        theme: 'Daily life',
        title: 'Twenty Years Later',
        text: `The invitation arrived in a group chat I had muted years ago: a reunion for our class of 2006, at the same seaside restaurant in Bodrum where we had celebrated finishing high school. My first instinct was to make my excuses. Little did I know that the evening would turn out to be one of the most unsettling and, in the end, most reassuring of my adult life.

What struck me first was how quickly we slipped back into our old roles. Within half an hour, Kaan was once again telling jokes nobody had asked for, Elif was organizing the seating plan, and I was hovering at the edge of conversations, waiting for an opening that never quite came. Twenty years, two degrees and a mortgage, and I was apparently still sixteen.

And yet the roles didn't quite fit anymore. Kaan's jokes, it emerged, were a way of steering the conversation away from his divorce. Elif admitted, over a second glass of wine, that she had always envied people like me who "didn't need to be in charge of everything." I had spent two decades assuming she found me dull.

It was Deniz, the boy who had sat silently at the back of every class, who stole the show. He is now a stand-up comedian, and when he got up to make an impromptu toast, he did a pitch-perfect impression of our chemistry teacher that brought the house down.

I left after midnight with sand in my shoes, a dozen new phone numbers and the odd sense that I had been carrying around a version of my past that nobody else recognized. We have agreed to meet again in five years. I have unmuted the chat.`,
        questions: [
          { id: 1, type: 'mc', q: 'How did the writer first react to the invitation?', options: ['eagerly', 'wanting to avoid going', 'with anger', 'with confusion about the date'], answer: 1 },
          { id: 2, type: 'mc', q: 'What does "slipped back into our old roles" mean?', options: ['started behaving as they had at school', 'argued about the past', 'swapped personalities', 'forgot who they were'], answer: 0 },
          { id: 3, type: 'mc', q: 'What did the writer discover about Elif?', options: ['She found him boring.', 'She had envied him.', 'She had moved abroad.', 'She disliked organizing.'], answer: 1 },
          { id: 4, type: 'mc', q: '"Brought the house down" means the impression…', options: ['damaged the restaurant', 'made everyone laugh loudly', 'embarrassed the teacher', 'ended the party'], answer: 1 },
          { id: 5, type: 'mc', q: "What is the writer's main realization?", options: ['Old friends never change.', 'His memory of the past was not shared by others.', 'Reunions are a waste of time.', 'He should have become a comedian.'], answer: 1 },
        ],
        vocab: [
          { word: 'little did I know', cefr: 'C1', meaning: 'I had no idea at the time (inversion)', example: 'Little did I know the evening would change my mind.', alternative: 'I had no inkling that (C2)' },
          { word: 'steal the show', cefr: 'C1', meaning: 'get the most attention and praise', example: 'Deniz stole the show with his toast.', alternative: 'upstage everyone (C1)' },
          { word: 'bring the house down', cefr: 'C1', meaning: 'make an audience laugh or cheer loudly', example: 'His impression brought the house down.', alternative: 'have them in stitches (C1)' },
        ],
      },
      {
        id: 'r-c1-overtourism',
        fn: 'evaluative',
        theme: 'Travel',
        title: 'The Overtourism Paradox',
        text: `Few phrases capture the mood of modern travel quite like "it's been ruined by tourists", usually uttered by a tourist. The complaint has become so familiar that it is easy to overlook the paradox at its heart: every visitor who laments the crowds is, by definition, part of them.

That is not to say the problem is imaginary. In parts of Cappadocia, the dawn sky is now so crowded with balloons that some flights are delayed simply to avoid collisions. In historic city centers from Venice to Dubrovnik, residents have been steadily priced out by short-term rentals, leaving neighborhoods that look picturesque but feel oddly hollow. What these places are losing is not their beauty but their ordinary life: the bakery that becomes a souvenir shop, the school that closes for lack of children.

The usual remedies are blunt. Entry fees and visitor caps may thin the crowds, but they also risk turning cities into theme parks for the affluent. Banning cruise ships protects one waterfront while redirecting the problem to the next. Rarely do such measures address the underlying issue, which is not the number of visitors so much as their concentration in the same places, at the same hours, chasing the same photograph.

There is a case, then, for a subtler approach: spreading visits across seasons, promoting lesser-known towns, and giving residents a genuine say in how tourism revenue is spent. None of this makes for dramatic headlines, and none of it will satisfy those who long for an unspoiled paradise that probably never existed.

Perhaps the most honest response is to travel a little more thoughtfully: to go in November rather than August, to stay longer, and to spend money where locals actually live. It is not a solution, exactly. But it beats pretending that the problem is always somebody else.`,
        questions: [
          { id: 1, type: 'mc', q: 'What is the paradox mentioned in the first paragraph?', options: ['Tourists who complain about tourists are part of the crowd.', 'Tourism makes places both rich and poor.', 'Popular places are often empty.', 'Locals dislike traveling.'], answer: 0 },
          { id: 2, type: 'mc', q: 'According to the writer, what are popular places really losing?', options: ['their beauty', 'their everyday local life', 'their history', 'their income'], answer: 1 },
          { id: 3, type: 'mc', q: 'Why does the writer call the usual remedies "blunt"?', options: ['They are too expensive.', 'They are crude and have side effects.', 'They are illegal.', 'They are popular with residents.'], answer: 1 },
          { id: 4, type: 'mc', q: '"Rarely do such measures address the underlying issue" means the measures…', options: ['usually solve the main problem', 'seldom tackle the real cause', 'are rarely used', 'are too complicated'], answer: 1 },
          { id: 5, type: 'mc', q: "The writer's tone in the final paragraph is…", options: ['pessimistic and angry', 'pragmatic and slightly wry', 'enthusiastic and idealistic', 'neutral and technical'], answer: 1 },
        ],
        vocab: [
          { word: 'be priced out', cefr: 'C1', meaning: 'be forced to leave because prices are too high', example: 'Residents have been priced out by short-term rentals.', alternative: 'be displaced (C1)' },
          { word: 'rarely do …', cefr: 'C1', meaning: 'negative adverb + inversion for emphasis', example: 'Rarely do such measures address the real issue.', alternative: 'seldom do … (C1)' },
          { word: 'it beats …', cefr: 'C1', meaning: 'it is better than (informal)', example: 'It beats pretending the problem is someone else.', alternative: 'it is preferable to (B2)' },
        ],
      },
      {
        id: 'r-c1-translation',
        fn: 'evaluative',
        theme: 'Tech',
        title: 'Lost in Machine Translation?',
        text: `It has become fashionable to declare that machine translation will make human translators obsolete within a decade. Having spent a month comparing three popular translation tools on everything from restaurant menus to a short story by a contemporary Turkish novelist, I am inclined to think the obituary is premature, though not entirely misplaced.

Let us begin with what the machines do astonishingly well. For instructions, emails and news reports, the output was not merely serviceable but often excellent: accurate, fluent and produced in seconds. Anyone who has ever tried to decipher a tax form in a foreign language will appreciate what a leap forward this represents. It would be churlish to pretend otherwise.

Literature, however, is another matter. Faced with a passage in which a grandmother scolds her grandson using a proverb about a camel and a minaret, all three tools produced grammatically flawless sentences that missed the joke entirely. One rendered the proverb literally, leaving English readers baffled; another replaced it with a bland paraphrase that drained the scene of its affection. What was lost was not meaning, in the narrow sense, but voice.

That distinction matters. Much of what professional translators do is not converting words but making choices: when to preserve strangeness, when to smooth it over, how much the reader should feel the original language beneath the surface. These are judgments rooted in taste and cultural knowledge, and no amount of data seems to substitute for them, at least not yet.

The likelier future, then, is not replacement but a division of labor. Machines will handle the bulk of routine text, and human translators will increasingly be paid for precisely the things machines cannot do. Whether the market will value those skills enough to sustain a profession is, admittedly, a different and more troubling question.`,
        questions: [
          { id: 1, type: 'mc', q: 'What is the writer\'s view of the claim that translators will soon be obsolete?', options: ['completely right', 'premature, though partly reasonable', 'absurd and offensive', 'already proven'], answer: 1 },
          { id: 2, type: 'mc', q: '"It would be churlish to pretend otherwise" means…', options: ['It would be ungracious to deny that the tools are good.', 'It would be dangerous to use the tools.', 'It would be expensive to avoid them.', 'It would be funny to ignore them.'], answer: 0 },
          { id: 3, type: 'mc', q: 'What did the tools fail to capture in the literary passage?', options: ['the grammar', 'the basic meaning', 'the voice and humor', 'the names'], answer: 2 },
          { id: 4, type: 'mc', q: 'According to the writer, what do translators mainly do?', options: ['type quickly', 'make choices based on taste and cultural knowledge', 'check grammar', 'memorize vocabulary'], answer: 1 },
          { id: 5, type: 'mc', q: 'How does the text end?', options: ['with optimistic certainty', 'with an unresolved concern', 'with a call to ban machines', 'with a joke'], answer: 1 },
        ],
        vocab: [
          { word: 'premature', cefr: 'C1', meaning: 'happening or said too early', example: 'The obituary for translators is premature.', alternative: 'jumping the gun (idiom)' },
          { word: 'churlish', cefr: 'C1', meaning: 'rude and ungenerous', example: 'It would be churlish to deny their progress.', alternative: 'ungracious (C1)' },
          { word: 'division of labor', cefr: 'C1', meaning: 'splitting work so each side does what it does best', example: 'The future is a division of labor.', alternative: 'a split of responsibilities (B2)' },
        ],
      },
    ],
    C2: [
      {
        id: 'r-c2-airline',
        fn: 'transactional',
        theme: 'Travel',
        title: 'Re: Your Complaint, Reference 48-2217',
        text: `Dear Mr. Aydın,

Thank you for taking the time to contact us regarding flight SA 412 from Istanbul to Amsterdam on 14 March. We were genuinely sorry to learn that your journey fell short of the standards you have come to expect from Seabird Air, and we appreciate the candor with which you described it.

Having reviewed the matter in detail, we can confirm that the departure was delayed by four hours and twenty minutes. This delay was attributable to an unforeseen operational requirement, namely the late arrival of the inbound aircraft, which was itself affected by air traffic restrictions beyond our control. As such, the delay does not fall within the scope of the statutory compensation to which you refer in your letter.

We note your observation that the meal voucher provided at the gate "would barely cover a bottle of water." While voucher values are set according to standard guidelines, we accept that airport prices may on occasion exceed them, and we have shared your feedback with the relevant team.

Regarding your connecting flight to Rotterdam, our records show that you were rebooked on the next available service, departing the following morning. We understand that you chose instead to travel by train at your own expense. Although we are unable to reimburse costs incurred through alternative arrangements made independently, we would, as a gesture of goodwill, like to offer you 5,000 Seabird Miles, which will be credited to your account within 30 days and may be redeemed against future travel, subject to availability.

Should you wish to pursue the matter further, you are entitled to refer your complaint to the national aviation authority within six months of the date of this letter. Please quote the reference number above in any future correspondence.

We value your custom and look forward to welcoming you on board again.

Yours sincerely, Customer Relations, Seabird Air`,
        questions: [
          { id: 1, type: 'mc', q: 'What does the airline actually offer Mr. Aydın?', options: ['a full refund', 'the cost of his train ticket', '5,000 loyalty miles', 'statutory compensation'], answer: 2 },
          { id: 2, type: 'mc', q: 'On what grounds does the airline refuse statutory compensation?', options: ['The delay was under two hours.', 'It says the cause was beyond its control.', 'Mr. Aydın complained too late.', 'He accepted a meal voucher.'], answer: 1 },
          { id: 3, type: 'mc', q: '"We have shared your feedback with the relevant team" most likely signals…', options: ['a firm promise to raise voucher values', 'a polite acknowledgment with no concrete commitment', 'an admission of legal fault', 'an offer of compensation'], answer: 1 },
          { id: 4, type: 'short', q: 'Within how many months can he refer the complaint to the aviation authority?', accept: [['six', '6']] },
          { id: 5, type: 'mc', q: 'The register of the letter is best described as…', options: ['warm and apologetic in substance', 'courteous in tone but firm and noncommittal in substance', 'openly hostile', 'casual and friendly'], answer: 1 },
        ],
        vocab: [
          { word: 'attributable to', cefr: 'C2', meaning: 'caused by (formal)', example: 'The delay was attributable to the late inbound aircraft.', alternative: 'owing to (C1)' },
          { word: 'a gesture of goodwill', cefr: 'C2', meaning: 'something offered to keep good relations, not as an admission of fault', example: 'As a gesture of goodwill, we offer 5,000 miles.', alternative: 'an ex gratia payment (C2, legal)' },
          { word: 'subject to', cefr: 'C1', meaning: 'depending on a condition', example: 'Miles may be redeemed, subject to availability.', alternative: 'contingent on (C2)' },
        ],
      },
      {
        id: 'r-c2-policy',
        fn: 'transactional',
        theme: 'Tech',
        title: 'Memo: Revised Remote Access Policy',
        text: `To all staff, from the Information Security Office. Subject: revised policy on remote access, effective 1 February.

Following the review commissioned after last autumn's incident (about which, colleagues will recall, a great deal was said and very little was learned), the Information Security Office has revised the conditions under which company systems may be accessed from outside our offices. The key changes are summarized below; the full policy is available on the intranet and supersedes all previous guidance.

1. Devices. Remote access will henceforth be permitted only from company-issued laptops. Personal devices, including those previously registered under the "bring your own device" scheme, will lose access on 1 February. Staff who rely on personal devices should request a replacement through the IT portal no later than 15 January; requests received thereafter cannot be guaranteed before the deadline.

2. Authentication. Two-factor authentication is now mandatory for all accounts, not merely for those with administrative privileges. Codes sent by text message will no longer be accepted; staff must use the authenticator app.

3. Public networks. Connecting to company systems over public Wi-Fi without the corporate VPN is prohibited. This applies, perhaps needless to say, to airport lounges, hotel lobbies and the café on the ground floor, whatever its claims about the strength of its signal.

4. Travel. Staff intending to work from abroad for more than five consecutive working days must notify the Security Office at least ten working days in advance, as certain jurisdictions impose restrictions on encrypted traffic. A list of the countries concerned is maintained on the intranet and updated quarterly.

Breaches of the policy may result in access being suspended pending investigation. We recognize that some of these measures will be experienced as an inconvenience. They are, nonetheless, considerably less inconvenient than the alternative, as those who spent last November rebuilding their files from paper notes may be inclined to agree.`,
        questions: [
          { id: 1, type: 'mc', q: "What is the tone of the remark in brackets about last autumn's incident?", options: ['neutral and factual', 'dryly critical', 'openly furious', 'apologetic'], answer: 1 },
          { id: 2, type: 'mc', q: 'What should staff who use personal devices do?', options: ['register them again', 'request a company laptop by 15 January', 'install a VPN on them', 'stop working remotely'], answer: 1 },
          { id: 3, type: 'yesno', q: 'Will codes sent by text message still be accepted?', answer: 'no' },
          { id: 4, type: 'short', q: 'How many working days in advance must staff notify the office before working abroad?', accept: [['ten', '10']] },
          { id: 5, type: 'mc', q: 'The final sentence implies that…', options: ['the measures are optional', 'the previous incident caused serious disruption', 'paper notes are now required', 'the writer disagrees with the policy'], answer: 1 },
        ],
        vocab: [
          { word: 'supersede', cefr: 'C2', meaning: 'replace something older or less up to date', example: 'The new policy supersedes all previous guidance.', alternative: 'replace (B1)' },
          { word: 'henceforth', cefr: 'C2', meaning: 'from now on (formal)', example: 'Access will henceforth be limited to company laptops.', alternative: 'from now on (B1)' },
          { word: 'pending', cefr: 'C1', meaning: 'while waiting for something to happen', example: 'Access may be suspended pending investigation.', alternative: 'until (B1)' },
        ],
      },
      {
        id: 'r-c2-wherefrom',
        fn: 'interactional',
        theme: 'Daily life',
        title: 'Where Are You Really From?',
        text: `There is a particular expression people wear just before they ask where I am really from. It is a sort of polite squint, as though I were a painting whose signature they couldn't quite make out. I have been on the receiving end of it, by my own conservative estimate, some four thousand times.

The facts are unremarkable. My mother is from Izmir and my father from Glasgow; I grew up in Manchester, spent my twenties in Istanbul and now live, for reasons that made sense at the time, in a small town in Ohio. My accent, according to my sister, has the structural integrity of a sandcastle at high tide. It shifts depending on whom I'm speaking to, how tired I am and, crucially, whether I'm trying to return something to a store.

For years I treated the question as a test I was failing. I would deliver a breathless family history, complete with grandparents, and watch my questioner's interest fade somewhere around the second migration. Lately I've tried brevity. "Manchester," I say, which is true, and which satisfies precisely nobody.

What I have come to suspect is that the question is rarely about me at all. People ask it the way they might ask about the weather in a city they once visited: as a way of placing a stranger on a map they already carry around in their heads. That is not, in itself, unkind. It is simply that some of us don't fit on a single map, and the effort of folding ourselves to fit can be wearing.

My daughter, who is six, has solved the problem with characteristic efficiency. Asked recently by a well-meaning neighbor where she was from, she considered the matter and replied, "Upstairs." The neighbor laughed. I have rarely been prouder.

I may adopt her answer. It has the considerable merit of being accurate, and it does, at least, put me on a map.`,
        questions: [
          { id: 1, type: 'mc', q: 'Comparing the writer to a painting with an unclear signature suggests that people are…', options: ['admiring the writer', 'trying to identify and categorize the writer', 'confused by art', 'being rude on purpose'], answer: 1 },
          { id: 2, type: 'mc', q: "What does the sandcastle image say about the writer's accent?", options: ['It is very strong.', 'It is unstable and easily changes.', 'It is beautiful.', 'It is old-fashioned.'], answer: 1 },
          { id: 3, type: 'mc', q: '"Which satisfies precisely nobody" is an example of…', options: ['dry, ironic understatement', 'a formal complaint', 'a factual statistic', 'a direct insult'], answer: 0 },
          { id: 4, type: 'mc', q: 'According to the writer, why do people usually ask the question?', options: ['to be hostile', 'to fit a stranger into a picture they already have', 'to learn about history', 'to practice their language skills'], answer: 1 },
          { id: 5, type: 'short', q: "What was the daughter's one-word answer?", accept: [['upstairs']] },
        ],
        vocab: [
          { word: 'be on the receiving end', cefr: 'C1', meaning: 'be the person something is done to', example: 'I have been on the receiving end of that look many times.', alternative: 'bear the brunt of (C2, for something bad)' },
          { word: 'wearing', cefr: 'C2', meaning: 'tiring, especially over time', example: 'The effort of fitting in can be wearing.', alternative: 'draining (C1)' },
          { word: 'have the merit of', cefr: 'C2', meaning: 'have a good quality, often a modest one', example: 'Her answer has the merit of being accurate.', alternative: 'have the advantage of (B2)' },
        ],
      },
      {
        id: 'r-c2-letters',
        fn: 'interactional',
        theme: 'Culture',
        title: 'Letters Across the Bosphorus',
        text: `Üsküdar, 3 October. Dear Selim,

It has been brought to my attention, chiefly by you, that I have not answered your last three messages. In my defense, they were voice notes, each longer than a modest opera, and I am not a man who listens to opera on a crowded ferry. I have therefore resorted to the only medium that allows me to reply at my own pace: ink.

News, such as it is. The new job is everything the interview promised, by which I mean that nobody mentioned the commute. My landlord has discovered painting and is practicing on the stairwell. I have taken up running, or rather, I have bought the shoes, which I understand is the traditional first step. The second step, I am reliably informed, is to leave them by the door where they can watch you feel guilty.

I gather from your opera that you are thinking of leaving the agency. You will, no doubt, do as you please, as you have since we were eleven. But if you want my view, and you have never once wanted it, I would wait until spring. Nothing good has ever been decided in November.

Write back. Briefly. Yours, from the other continent, Murat

Beşiktaş, 9 October. Dear Murat,

What a joy to receive an actual letter, delivered by an actual mail carrier, from someone who lives forty minutes away. I have framed the envelope.

You will be relieved to hear that I have taken your advice, in the sense that I have read it. I resigned on Tuesday. To be fair to you, you could not have known that the decision had been made in September, which is a much more reliable month.

Come for dinner on Saturday. I will cook; you will complain about the ferry. Bring the shoes. We can admire them together.

Your oldest friend and (reluctant) correspondent, Selim`,
        questions: [
          { id: 1, type: 'mc', q: "Why did Murat write a letter instead of answering Selim's messages?", options: ['He had lost his phone.', "He found Selim's long voice notes impractical.", 'He was traveling abroad.', 'He wanted to practice his handwriting.'], answer: 1 },
          { id: 2, type: 'mc', q: 'What is ironic about Murat saying he has "taken up running"?', options: ['He has only bought the shoes.', 'He runs every day.', 'He hates shoes.', 'He runs on the ferry.'], answer: 0 },
          { id: 3, type: 'mc', q: "How does Selim respond to Murat's advice?", options: ['He follows it completely.', 'He acknowledges it, but he had already decided.', 'He angrily rejects it.', 'He asks for more advice.'], answer: 1 },
          { id: 4, type: 'mc', q: '"I have framed the envelope" is best understood as…', options: ['a sincere statement of pride', 'affectionate mockery', 'an insult', 'a request for more letters'], answer: 1 },
          { id: 5, type: 'mc', q: 'What best describes the relationship between the two men?', options: ['formal colleagues', 'old friends who tease each other', 'rivals', 'strangers'], answer: 1 },
        ],
        vocab: [
          { word: 'in my defense', cefr: 'C1', meaning: 'used to explain or excuse your behavior', example: 'In my defense, the voice notes were very long.', alternative: 'to be fair to myself (B2)' },
          { word: 'resort to', cefr: 'C1', meaning: 'use something because nothing else works', example: 'I have resorted to ink.', alternative: 'fall back on (C1)' },
          { word: 'such as it is', cefr: 'C2', meaning: 'used to say something is not very impressive', example: 'News, such as it is.', alternative: 'for what it\'s worth (C1)' },
        ],
      },
      {
        id: 'r-c2-toaster',
        fn: 'evaluative',
        theme: 'Tech',
        title: 'Review: The Toastly Pro, a Toaster for Our Times',
        text: `For too long, the humble toaster has languished in the dark ages, content merely to brown bread. Thankfully, the Toastly Pro (649 dollars, subscription not included) has arrived to rescue breakfast from the tyranny of simplicity.

Setup is a breeze, provided one has a spare afternoon. After downloading the companion app, creating an account, accepting the privacy policy (a brisk forty-two pages) and updating the firmware twice, I was ready to toast. Or rather, I was ready to be told that my bread had not been recognized and would I like to purchase a Toastly Certified Loaf.

Once that minor hurdle was cleared, the results were, I must concede, perfectly adequate. The toast was toasted. Its color could be adjusted from "Whisper" to "Volcanic" across eleven settings, all of which looked suspiciously like the three settings on my old toaster. The app, meanwhile, congratulated me on my "toasting streak" and suggested I share my achievement with friends. I declined, out of modesty. My friends, I suspect, will survive the loss, though the app sent two reminders that evening in case I had reconsidered.

Particularly impressive is the Toastly's commitment to continuous improvement. One morning it refused to operate until it had installed an update which, the release notes informed me, "enhances the toasting experience." The experience, so enhanced, was a cold breakfast and a late arrival at work.

Purists will object that a toaster requiring a Wi-Fi connection, a user account and a monthly fee has somehow missed the point of toast. They are, of course, entirely right, but it seems a shame to let that spoil an otherwise thoroughly modern product.

Verdict: the Toastly Pro answers a question nobody asked with a confidence that is almost admirable. Four stars, reduced to two once you have read the subscription terms.`,
        questions: [
          { id: 1, type: 'mc', q: "What is the writer's real attitude to the Toastly Pro?", options: ['genuine admiration', 'mocking criticism disguised as praise', 'neutral description', 'confusion'], answer: 1 },
          { id: 2, type: 'mc', q: '"Setup is a breeze, provided one has a spare afternoon" is…', options: ['a sincere compliment', 'ironic: setup is actually long and tedious', 'a technical instruction', 'a comment on the weather'], answer: 1 },
          { id: 3, type: 'mc', q: 'What does the writer suggest about the eleven color settings?', options: ['They are much better than before.', 'They make little real difference.', 'They are dangerous.', 'They are hard to read.'], answer: 1 },
          { id: 4, type: 'mc', q: 'What actually happened after the update that "enhances the toasting experience"?', options: ['The toast was perfect.', 'He had a cold breakfast and was late for work.', 'The toaster broke for good.', 'He shared his streak with friends.'], answer: 1 },
          { id: 5, type: 'mc', q: '"Answers a question nobody asked" means the product…', options: ['solves a real problem', 'is unnecessary', 'is cheap', 'is easy to use'], answer: 1 },
        ],
        vocab: [
          { word: 'languish', cefr: 'C2', meaning: 'stay in an unpleasant or neglected state for a long time', example: 'The toaster has languished in the dark ages.', alternative: 'stagnate (C1)' },
          { word: 'concede', cefr: 'C1', meaning: 'admit, often reluctantly, that something is true', example: 'The results were, I must concede, adequate.', alternative: 'grant (C1)' },
          { word: 'purist', cefr: 'C2', meaning: 'someone who wants things done in the traditional, correct way', example: 'Purists will object to a toaster with Wi-Fi.', alternative: 'traditionalist (C1)' },
        ],
      },
      {
        id: 'r-c2-theater',
        fn: 'evaluative',
        theme: 'Culture',
        title: "Review: 'The Matchmaker of Galata' at the Moda Stage",
        text: `There is a moment, about forty minutes into the Moda Stage's new production of The Matchmaker of Galata, when the matchmaker herself turns to the audience, raises an eyebrow and asks whether any of us are still single. It is the evening's best joke, and it is not in the script. That, in miniature, is both the triumph and the trouble of Leyla Arslan's restless, inventive and occasionally exhausting revival.

The original, a nineteenth-century farce about a widow who arranges everyone's marriages but her own, is slight material: a confection of mistaken identities and slammed doors. Arslan clearly knows this, and has set about inflating it with considerable ingenuity. The action has been moved to a present-day dating agency; the suitors communicate by video call; a chorus of delivery couriers comments on the plot in rhyming couplets. Much of this is very funny. Some of it is merely busy.

The problem is not ambition but trust. Arslan seems not to trust the play to hold our attention for more than ninety seconds at a time, and so nothing is permitted to land before something else arrives to distract us. When, in the second act, the widow finally confesses her own loneliness, the scene is undercut by a projected text message that gets the night's biggest laugh. It is a clever gag. It is also the precise moment the production stops being about anyone.

Which is a pity, because in Selin Demir the production has a matchmaker of real depth. Demir plays her as a woman who has made a career of other people's happiness because it is safer than pursuing her own, and in the rare moments of stillness she is permitted, she is quietly devastating.

Go, by all means. You will laugh a great deal and admire the craftsmanship. But you may find yourself, on the walk home, wishing that someone had trusted the old play, and its remarkable lead, to do a little more of the talking.`,
        questions: [
          { id: 1, type: 'mc', q: '"That, in miniature, is both the triumph and the trouble" means the improvised joke…', options: ["sums up the production's strengths and weaknesses", 'was the only good moment', 'was a mistake by the actor', 'was cut from later shows'], answer: 0 },
          { id: 2, type: 'mc', q: 'How does the reviewer describe the original play?', options: ['deep and tragic', 'light and insubstantial', 'long and dull', 'modern and political'], answer: 1 },
          { id: 3, type: 'mc', q: "According to the reviewer, what is the production's main weakness?", options: ['poor acting', 'a lack of trust in the material, leading to constant distraction', 'too little humor', 'an old-fashioned setting'], answer: 1 },
          { id: 4, type: 'mc', q: 'What happens when the widow confesses her loneliness?', options: ['The audience cries.', 'A joke undercuts the emotional moment.', 'The lights go out.', 'The chorus sings.'], answer: 1 },
          { id: 5, type: 'mc', q: "The reviewer's overall verdict is…", options: ['an unqualified rave', 'a dismissive pan', 'qualified praise with reservations', 'no clear opinion'], answer: 2 },
        ],
        vocab: [
          { word: 'undercut', cefr: 'C2', meaning: 'weaken the effect of something', example: 'The scene is undercut by a joke.', alternative: 'undermine (C1)' },
          { word: 'slight', cefr: 'C2', meaning: '(of a work) light, without much depth', example: 'The original farce is slight material.', alternative: 'lightweight (C1)' },
          { word: 'by all means', cefr: 'C1', meaning: 'certainly; please do', example: 'Go, by all means.', alternative: 'feel free to (B1)' },
        ],
      },
    ],
  },
  listening: {
    B1: [
      {
        id: 'l-b1-catchup',
        fn: 'interactional',
        theme: 'Daily life',
        title: 'Bumping into an Old Friend',
        rate: 1,
        script: `Zeynep: Burak? No way! I haven't seen you in [ages]!
Burak: Zeynep! It's been, what, three years? How've you been?
Zeynep: Good, thanks. Busy, though. I've just [started] a new job at a design studio.
Burak: That's great! And are you still living in Kadıköy?
Zeynep: No, we [moved] to Üsküdar last spring. It's quieter, and we've got a little [garden] now.
Burak: Lucky you! Oh, and guess what? I've got [engaged]!
Zeynep: Congratulations! You've got to tell me everything. Have you got time for a [coffee]?`,
        questions: [
          { id: 1, q: 'How long has it been since they last met?', options: ['about a year', 'about three years', 'about ten years'], answer: 1 },
          { id: 2, q: 'Why does Zeynep like living in Üsküdar?', options: ['It is closer to work.', 'It is quieter and has a garden.', 'It is cheaper.'], answer: 1 },
          { id: 3, q: "What is Burak's big news?", options: ['He has a new job.', 'He is going to get married.', 'He has moved abroad.'], answer: 1 },
        ],
        vocab: [
          { word: 'in ages', cefr: 'B1', meaning: 'for a very long time (informal)', example: "I haven't seen you in ages!", alternative: 'in a long while (B2)' },
          { word: 'guess what?', cefr: 'B1', meaning: 'used before surprising news', example: "Guess what? I've got engaged!", alternative: "you'll never believe this (B2)" },
        ],
      },
      {
        id: 'l-b1-teammate',
        fn: 'interactional',
        theme: 'Gaming',
        title: 'A New Teammate',
        rate: 1,
        script: `Kai: Hey, are you the new player? I'm Kai. Welcome to the [team]!
Efe: Thanks! I'm Efe. I'm a bit [nervous], to be honest. I've only played this game for a month.
Kai: Don't worry, we've all been there. Where are you [playing] from?
Efe: Izmir. It's nearly [midnight] here.
Kai: Ha, it's only six in the evening in Toronto. So, what do you usually [play] as?
Efe: I usually heal the others. I'm not great at [fighting] yet.
Kai: Perfect. We really need a healer. Stick with me and you'll be fine.`,
        questions: [
          { id: 1, q: 'How long has Efe played the game?', options: ['a week', 'a month', 'a year'], answer: 1 },
          { id: 2, q: 'What time is it in Toronto?', options: ['midnight', 'six in the evening', 'six in the morning'], answer: 1 },
          { id: 3, q: "Why is Kai happy about Efe's role?", options: ['The team needs a healer.', 'Efe is a strong fighter.', 'Efe knows the game well.'], answer: 0 },
        ],
        vocab: [
          { word: "we've all been there", cefr: 'B1', meaning: 'we have all had the same experience', example: "Don't worry, we've all been there.", alternative: "I know the feeling (B1)" },
          { word: 'stick with', cefr: 'B1', meaning: 'stay close to someone', example: "Stick with me and you'll be fine.", alternative: 'keep close to (B1)' },
        ],
      },
      {
        id: 'l-b1-phones',
        fn: 'evaluative',
        theme: 'Tech',
        title: 'Which Phone Should I Buy?',
        rate: 1,
        script: `Ana: I can't decide between these two phones. What do you think?
Onur: Well, the Nova is [cheaper], and the battery lasts two days.
Ana: True, but the camera on the Zenith is much [better]. I take loads of photos.
Onur: Sure, but is it worth paying three hundred more? In my [opinion], that's a lot for a camera.
Ana: Hmm. The Zenith is also [lighter], though. The Nova feels heavy in my bag.
Onur: Fair enough. If photos matter most to you, I'd go for the Zenith. If not, save your [money].`,
        questions: [
          { id: 1, q: 'What is one advantage of the Nova?', options: ['a better camera', 'a longer battery life', 'it is lighter'], answer: 1 },
          { id: 2, q: 'How much more does the Zenith cost?', options: ['one hundred', 'two hundred', 'three hundred'], answer: 2 },
          { id: 3, q: "What is Onur's final advice?", options: ['Always buy the cheaper phone.', 'Choose the Zenith only if photos matter most.', 'Wait for a new model.'], answer: 1 },
        ],
        vocab: [
          { word: 'is it worth …?', cefr: 'B1', meaning: 'is it good enough to justify the cost?', example: 'Is it worth paying three hundred more?', alternative: 'does it justify the price? (B2)' },
          { word: 'fair enough', cefr: 'B1', meaning: 'that is reasonable; I accept your point', example: 'Fair enough. Then go for the Zenith.', alternative: 'point taken (B2)' },
          { word: 'go for', cefr: 'B1', meaning: 'choose', example: "I'd go for the Zenith.", alternative: 'opt for (B2)' },
        ],
      },
      {
        id: 'l-b1-festival',
        fn: 'evaluative',
        theme: 'Culture',
        title: 'Was the Festival Worth It?',
        rate: 1,
        script: `Host: So, you both went to the Sunset Music Festival last weekend. Was it [worth] the money?
Leyla: Absolutely. The bands were [amazing], and the location by the sea was beautiful.
Murat: I enjoyed the music too, but honestly, the [organization] was terrible. We waited an hour just to get in.
Leyla: That's true, the [lines] were long. But once you were inside, it was fine.
Murat: Maybe. But twelve dollars for a [sandwich]? That's ridiculous.
Leyla: Ha! Next year bring your own [food], then.`,
        questions: [
          { id: 1, q: 'What did Leyla like most?', options: ['the food', 'the bands and the location', 'the short lines'], answer: 1 },
          { id: 2, q: "What was Murat's main complaint?", options: ['The music was bad.', 'The festival was badly organized.', 'It rained.'], answer: 1 },
          { id: 3, q: 'What does Leyla suggest for next year?', options: ['Stay at home.', 'Bring your own food.', 'Arrive later.'], answer: 1 },
        ],
        vocab: [
          { word: 'worth the money', cefr: 'B1', meaning: 'good enough for the price you paid', example: 'Was the festival worth the money?', alternative: 'good value for money (B2)' },
          { word: 'ridiculous', cefr: 'B1', meaning: 'silly or unreasonable', example: 'Twelve dollars for a sandwich? That\'s ridiculous.', alternative: 'outrageous (B2), extortionate (C1)' },
        ],
      },
    ],
    B2: [
      {
        id: 'l-b2-wedding',
        fn: 'interactional',
        theme: 'Culture',
        title: 'The Missing Rings',
        rate: 1.05,
        script: `Ece: So how was your cousin's wedding? I saw the photos. It looked [gorgeous].
Tolga: It was, in the end. But you wouldn't believe the morning we had. The [rings] went missing.
Ece: No! Someone must have [taken] them by accident.
Tolga: That's what we thought. We turned the whole house upside down. Turns out my little nephew had [hidden] them in a cereal box.
Ece: He can't have done it on purpose, surely?
Tolga: Oh, he did. He'd heard someone say the rings were the most [precious] thing in the house, so he decided to keep them safe.
Ece: That's adorable. If I'd been the bride, I'd have [panicked], though.
Tolga: She did, a bit. But by the time we found them, everyone was laughing.`,
        questions: [
          { id: 1, q: 'What went wrong on the morning of the wedding?', options: ['The bride was late.', 'The rings disappeared.', 'The cake fell.'], answer: 1 },
          { id: 2, q: 'Why did the nephew hide the rings?', options: ['He wanted to play a joke.', 'He wanted to keep them safe.', 'He wanted to sell them.'], answer: 1 },
          { id: 3, q: 'How did the situation end?', options: ['Everyone was laughing.', 'The wedding was canceled.', 'The nephew was punished.'], answer: 0 },
        ],
        vocab: [
          { word: 'turn upside down', cefr: 'B2', meaning: 'search a place very thoroughly', example: 'We turned the whole house upside down.', alternative: 'ransack (C1)' },
          { word: 'turns out', cefr: 'B2', meaning: 'it was discovered that (informal)', example: 'Turns out my nephew had hidden them.', alternative: 'as it transpired (C2)' },
          { word: "can't have done", cefr: 'B2', meaning: 'it is impossible that someone did it', example: "He can't have done it on purpose.", alternative: "couldn't possibly have (C1)" },
        ],
      },
      {
        id: 'l-b2-lisbon',
        fn: 'interactional',
        theme: 'Travel',
        title: 'A Video Call from Lisbon',
        rate: 1.05,
        script: `Selin: Can you hear me? The connection here's a bit [patchy].
Mert: Loud and clear! So? How's Lisbon treating you?
Selin: Honestly? Up and down. The city's [stunning], but finding a flat was a nightmare. I've moved three times in two months.
Mert: Three times? You must be exhausted.
Selin: I am. But I've finally found a place in Alfama, and my neighbor's [lovely]. She's been teaching me Portuguese in exchange for English [lessons].
Mert: That's brilliant. Do you ever get homesick?
Selin: All the time, mostly on Sundays. I'd kill for my mom's [breakfast]. Mind you, the pastries here go some way toward [making] up for it.`,
        questions: [
          { id: 1, q: 'How does Selin describe her experience so far?', options: ['entirely positive', 'mixed', 'very negative'], answer: 1 },
          { id: 2, q: 'How is Selin learning Portuguese?', options: ['at a language school', 'through an exchange with her neighbor', 'with an online course'], answer: 1 },
          { id: 3, q: 'When does she feel most homesick?', options: ['in the evenings', 'on Sundays', 'at work'], answer: 1 },
        ],
        vocab: [
          { word: 'up and down', cefr: 'B2', meaning: 'sometimes good, sometimes bad', example: "Honestly? It's been up and down.", alternative: 'a mixed bag (B2)' },
          { word: "I'd kill for", cefr: 'B2', meaning: 'I want something very much (informal)', example: "I'd kill for my mom's breakfast.", alternative: 'I long for (C1)' },
          { word: 'make up for', cefr: 'B2', meaning: 'compensate for something missing', example: 'The pastries go some way toward making up for it.', alternative: 'offset (C1)' },
        ],
      },
      {
        id: 'l-b2-esports',
        fn: 'evaluative',
        theme: 'Gaming',
        title: 'Radio Debate: Is Esports a Real Sport?',
        rate: 1.05,
        script: `Presenter: Today's question: should esports be treated as a real sport? Deniz, you're in favor.
Deniz: Absolutely. Professional players train eight hours a day. Their reaction times and [teamwork] are on a par with any athlete's.
Presenter: Professor Kaya, you're not convinced.
Kaya: Well, I don't doubt the skill involved. But a sport, to my mind, requires physical [effort]. Chess requires skill too, yet we don't call it athletics.
Deniz: Chess is actually [recognized] as a sport in many countries, though.
Kaya: Fair point. Even so, I'd argue that the health [risks] of sitting for eight hours undermine the comparison.
Deniz: Which is exactly why top teams now employ fitness [coaches].
Presenter: So perhaps the real question isn't whether it's a sport, but how it's [regulated].`,
        questions: [
          { id: 1, q: "What is Professor Kaya's main objection?", options: ['Esports require no skill.', 'A sport should involve physical effort.', 'Esports are too new.'], answer: 1 },
          { id: 2, q: 'How does Deniz answer the health argument?', options: ['He denies the health risks.', 'He says top teams employ fitness coaches.', 'He says chess is unhealthy too.'], answer: 1 },
          { id: 3, q: 'How does the presenter reframe the debate?', options: ['as a question of regulation', 'as a question of money', 'as a question of age'], answer: 0 },
        ],
        vocab: [
          { word: 'on a par with', cefr: 'B2', meaning: 'at the same level as', example: 'Their reaction times are on a par with any athlete\'s.', alternative: 'comparable to (B2)' },
          { word: 'to my mind', cefr: 'B2', meaning: 'in my opinion', example: 'To my mind, a sport needs physical effort.', alternative: 'as I see it (B2)' },
          { word: 'undermine', cefr: 'B2', meaning: 'make something weaker or less convincing', example: 'The health risks undermine the comparison.', alternative: 'erode (C1)' },
        ],
      },
    ],
    C1: [
      {
        id: 'l-c1-lease',
        fn: 'transactional',
        theme: 'Daily life',
        title: 'Renewing the Lease',
        rate: 1.1,
        script: `Landlord: Thanks for coming in. As I mentioned in my email, I'm looking at a fifteen percent [increase] when the lease renews.
Tenant: I appreciate the heads-up, but I have to say, that's quite steep. I've been here four years and never once paid [late].
Landlord: I don't dispute that for a second. But property taxes have gone up, and frankly, the going [rate] in this neighborhood is higher still.
Tenant: I understand. What I'd propose is eight percent, and in return I'd sign a two-year lease rather than one. That gives you [stability] and spares you the hassle of finding someone new.
Landlord: Hmm. Two years is tempting. Could we meet in the [middle]? Say, eleven?
Tenant: Eleven, provided the kitchen [faucet] gets fixed before I sign. It's been dripping since March.
Landlord: Done. I'll have a plumber come round by Friday.`,
        questions: [
          { id: 1, q: 'Why does the tenant think she deserves a smaller increase?', options: ['She has always paid on time.', 'The apartment is in poor condition.', 'Prices in the area are falling.'], answer: 0 },
          { id: 2, q: 'What does the tenant offer in exchange for a lower increase?', options: ['to pay six months in advance', 'to sign a longer lease', 'to do repairs herself'], answer: 1 },
          { id: 3, q: 'What increase do they finally agree on?', options: ['eight percent', 'eleven percent', 'fifteen percent'], answer: 1 },
        ],
        vocab: [
          { word: 'heads-up', cefr: 'C1', meaning: 'an advance warning (informal)', example: 'Thanks for the heads-up.', alternative: 'advance notice (B2)' },
          { word: 'steep', cefr: 'C1', meaning: '(of a price) too high', example: "That's quite a steep increase.", alternative: 'exorbitant (C2)' },
          { word: 'meet in the middle', cefr: 'C1', meaning: 'reach a compromise', example: 'Could we meet in the middle? Say, eleven?', alternative: 'split the difference (C1)' },
        ],
      },
      {
        id: 'l-c1-venue',
        fn: 'transactional',
        theme: 'Tech',
        title: 'Booking a Conference Venue',
        rate: 1.1,
        script: `Coordinator: Hi, I'm calling about the main hall for our developer conference on May twelfth. Is it still [available]?
Venue: Let me just check. Yes, it is, though I should warn you there's a second inquiry pending for the same [date].
Coordinator: Right. In that case, what would it take to secure it today?
Venue: A thirty percent deposit would hold it. The balance is due a month beforehand.
Coordinator: And your cancellation policy? Should we have to postpone, I'd rather not lose the whole [deposit].
Venue: Cancel more than sixty days out and you'll get it back in full. After that, I'm afraid it's [forfeited].
Coordinator: Understood. One more thing. What we really need is reliable Wi-Fi. Last year's venue [buckled] under four hundred laptops.
Venue: Not an issue. We've got a dedicated [bandwidth] package for events, though it is charged separately.
Coordinator: Then could you send me a quote with that included? I'll get it signed off this afternoon.`,
        questions: [
          { id: 1, q: 'Why does the coordinator want to book quickly?', options: ['Prices will rise tomorrow.', 'Another client is interested in the same date.', 'The conference is next week.'], answer: 1 },
          { id: 2, q: 'What happens if they cancel less than sixty days before the event?', options: ['They get a full refund.', 'They lose the deposit.', 'They pay double.'], answer: 1 },
          { id: 3, q: 'What does the coordinator want included in the quote?', options: ['catering', 'the bandwidth package', 'extra chairs'], answer: 1 },
        ],
        vocab: [
          { word: 'pending', cefr: 'C1', meaning: 'waiting to be decided', example: "There's a second inquiry pending.", alternative: 'outstanding (C1)' },
          { word: 'buckle under', cefr: 'C1', meaning: 'fail because of too much pressure', example: 'The Wi-Fi buckled under four hundred laptops.', alternative: 'give way under (C1)' },
          { word: 'sign off on', cefr: 'C1', meaning: 'give official approval', example: "I'll get it signed off this afternoon.", alternative: 'approve (B1), rubber-stamp (C2)' },
        ],
      },
      {
        id: 'l-c1-mentor',
        fn: 'interactional',
        theme: 'Daily life',
        title: 'Career Advice over Coffee',
        rate: 1.1,
        script: `Aslı: Thanks for making time, Hakan. I know you're swamped.
Hakan: Never too busy for you. So, what's on your mind?
Aslı: Well, I've been offered a team lead role. On paper, it's the obvious next [step]. But I'm torn. I love the hands-on work.
Hakan: I hear you. I was in exactly the same boat ten years ago. What tipped the [balance] for me was realizing I could still code, just less often.
Aslı: And did you ever [regret] it?
Hakan: Not for a minute, though the first six months were a steep learning [curve]. Managing people is a different beast altogether.
Aslı: That's what worries me. What if I'm just not cut out for it?
Hakan: Then you'll find out, and you can step back. It's not a one-way [door]. But for what it's worth, you're already the person everyone goes to when they're [stuck].`,
        questions: [
          { id: 1, q: 'Why is Aslı hesitant about the promotion?', options: ["She doesn't want more money.", 'She loves hands-on technical work.', 'She dislikes her team.'], answer: 1 },
          { id: 2, q: 'What helped Hakan make his decision?', options: ['realizing he could still code sometimes', 'a higher salary', 'advice from his boss'], answer: 0 },
          { id: 3, q: 'What does Hakan mean by "It\'s not a one-way door"?', options: ['The decision can be reversed.', 'The office has only one exit.', 'She must decide today.'], answer: 0 },
        ],
        vocab: [
          { word: 'be in the same boat', cefr: 'C1', meaning: 'be in the same difficult situation', example: 'I was in exactly the same boat ten years ago.', alternative: 'be in a similar position (B2)' },
          { word: 'be cut out for', cefr: 'C1', meaning: 'have the right qualities for something', example: "What if I'm not cut out for management?", alternative: 'be suited to (B2)' },
          { word: "for what it's worth", cefr: 'C1', meaning: 'used to offer an opinion modestly', example: "For what it's worth, everyone already asks you for help.", alternative: 'if it helps (B1)' },
        ],
      },
      {
        id: 'l-c1-cappadocia',
        fn: 'interactional',
        theme: 'Travel',
        title: 'The Trip That Went Sideways',
        rate: 1.1,
        script: `Can: Go on, then. How was Cappadocia? You've been suspiciously quiet about it.
Defne: Ha! Well, let's just say it didn't go quite according to [plan]. The balloon flight got canceled because of the wind.
Can: Oh no. Wasn't that the whole point of going?
Defne: Pretty much. And to add insult to [injury], our hotel had given our room away. We ended up in a cave room with no [heating].
Can: In November? You must've frozen!
Defne: We did. But here's the thing. The owner felt so [awful] that she invited us to her family's dinner. Her grandmother taught us to make mantı, and we ended up staying till two in the morning.
Can: So the disaster turned out to be a [blessing] in disguise.
Defne: Exactly. Not that I'd book that hotel again, mind you. But I wouldn't [trade] that evening for any balloon.`,
        questions: [
          { id: 1, q: 'Why was the balloon flight canceled?', options: ['bad weather', 'a strike', 'they overslept'], answer: 0 },
          { id: 2, q: 'What does "to add insult to injury" introduce?', options: ['an even worse problem', 'a joke', 'a solution'], answer: 0 },
          { id: 3, q: 'How does Defne feel about the trip now?', options: ['She regrets going.', 'The bad luck led to a memorable experience.', 'She wants a refund.'], answer: 1 },
        ],
        vocab: [
          { word: 'to add insult to injury', cefr: 'C1', meaning: 'to make a bad situation even worse', example: 'To add insult to injury, they had given our room away.', alternative: 'to make matters worse (B2)' },
          { word: 'a blessing in disguise', cefr: 'C1', meaning: 'something bad that has good results', example: 'The disaster was a blessing in disguise.', alternative: 'every cloud has a silver lining (C1)' },
          { word: 'mind you', cefr: 'C1', meaning: 'used to add a contrasting point (informal)', example: "Not that I'd go back, mind you.", alternative: 'having said that (B2)' },
        ],
      },
      {
        id: 'l-c1-museums',
        fn: 'evaluative',
        theme: 'Culture',
        title: 'Podcast: Do Museums Still Matter?',
        rate: 1.1,
        script: `Host: Welcome back. With so much art online, are museums losing their relevance? Nilay, you run a gallery in Istanbul.
Nilay: Far from it. If anything, the flood of images online has made the [original] more valuable. There's something about standing in front of a canvas that a screen simply can't [replicate].
Host: Jonas, you're more skeptical.
Jonas: I wouldn't say skeptical. More... concerned. What worries me is who museums are actually for. Ticket prices have [soared], and the audience is getting older and wealthier.
Nilay: That's a fair criticism, and one we take seriously. That's why we've introduced free evenings every Thursday.
Jonas: Which is commendable, but it's a [drop] in the ocean. Unless museums rethink their whole approach, they risk becoming playgrounds for the [elite].
Nilay: Strong words! But I'd argue the [solution] is evolution, not abolition.`,
        questions: [
          { id: 1, q: "What is Nilay's main argument?", options: ['Online images make originals more valuable.', 'Museums should go fully digital.', 'Tickets should cost more.'], answer: 0 },
          { id: 2, q: 'What is Jonas mainly concerned about?', options: ['the quality of the art', 'who has access to museums', 'museum architecture'], answer: 1 },
          { id: 3, q: 'What does Jonas mean by "a drop in the ocean"?', options: ['a very small effort compared to the problem', 'a big success', 'a waste of money'], answer: 0 },
        ],
        vocab: [
          { word: 'far from it', cefr: 'C1', meaning: 'not at all; the opposite is true', example: 'Losing relevance? Far from it.', alternative: 'quite the opposite (B2)' },
          { word: 'a drop in the ocean', cefr: 'C1', meaning: 'a tiny amount compared with what is needed', example: "Free evenings are a drop in the ocean.", alternative: 'a token gesture (C1)' },
          { word: 'commendable', cefr: 'C1', meaning: 'deserving praise', example: 'Which is commendable, but not enough.', alternative: 'praiseworthy (C1)' },
        ],
      },
      {
        id: 'l-c1-indie',
        fn: 'evaluative',
        theme: 'Gaming',
        title: 'Review Show: Ambitious but Flawed',
        rate: 1.1,
        script: `Host: Next up, Hollow Tide, the indie game everyone's talking about. Elif, you've played it to the end. Verdict?
Elif: Look, it's breathtakingly [ambitious]. The art direction alone is worth the price. But the controls are clunky, and the last third really drags on.
Host: Ozan, you were more [forgiving].
Ozan: I was, because it's made by a team of four. Not that that excuses everything, but you have to judge it on its own [terms].
Elif: I take your point, but players paying thirty dollars aren't grading on a [curve].
Ozan: Fair. Still, what it gets right, it gets so right. That storm level genuinely gave me [chills].
Elif: Oh, no argument there. I just wish they'd cut a few hours. Less really would have been [more].`,
        questions: [
          { id: 1, q: 'What does Elif praise?', options: ['the controls', 'the art direction', 'the length'], answer: 1 },
          { id: 2, q: 'Why is Ozan more forgiving?', options: ['The game is free.', 'It was made by a very small team.', 'He knows the developers.'], answer: 1 },
          { id: 3, q: 'What is Elif\'s main suggestion?', options: ['The game should be shorter.', 'The game needs more levels.', 'The price should be higher.'], answer: 0 },
        ],
        vocab: [
          { word: 'on its own terms', cefr: 'C1', meaning: 'by its own goals and limits, not others\'', example: 'You have to judge it on its own terms.', alternative: 'in its own right (C1)' },
          { word: 'drag on', cefr: 'C1', meaning: 'continue for too long', example: 'The last third drags on.', alternative: 'outstay its welcome (C2)' },
          { word: 'I take your point', cefr: 'C1', meaning: 'I accept what you say (before disagreeing)', example: 'I take your point, but players pay full price.', alternative: 'granted (C1)' },
        ],
      },
    ],
    C2: [
      {
        id: 'l-c2-claim',
        fn: 'transactional',
        theme: 'Travel',
        title: 'Disputing an Insurance Decision',
        rate: 1.15,
        script: `Agent: Thank you for holding. I've reviewed your file, and I'm afraid the decision to decline the claim [stands].
Kerem: I see. Could you walk me through the reasoning? The letter was, shall we say, somewhat [opaque].
Agent: Of course. The policy excludes losses arising from items left [unattended] in a public place.
Kerem: With respect, the bag wasn't unattended. It was at my feet, and it was taken while I was paying. I have a police report saying precisely that.
Agent: I appreciate that, but the assessor felt the circumstances were [ambiguous].
Kerem: Then perhaps the assessor could explain which part of "at my feet" is ambiguous. I'd like the decision [escalated] to a senior reviewer, please, and I'd like that request noted on the file.
Agent: I can certainly do that. You should hear back within ten working days.
Kerem: Thank you. And for the record, if the outcome's the same, I'll be taking it to the [ombudsman].`,
        questions: [
          { id: 1, q: 'Why was the claim declined?', options: ['The bag was considered unattended.', 'There was no police report.', 'The policy had expired.'], answer: 0 },
          { id: 2, q: "How would you describe Kerem's manner?", options: ['aggressive and rude', 'polite but firm, with a touch of irony', 'apologetic and hesitant'], answer: 1 },
          { id: 3, q: 'What does Kerem ask for?', options: ['a refund of his premium', 'a review by a more senior person', 'a new policy'], answer: 1 },
        ],
        vocab: [
          { word: 'walk someone through', cefr: 'C1', meaning: 'explain something step by step', example: 'Could you walk me through the reasoning?', alternative: 'talk someone through (C1)' },
          { word: 'opaque', cefr: 'C2', meaning: 'hard to understand; not clear', example: 'The letter was somewhat opaque.', alternative: 'impenetrable (C2)' },
          { word: 'for the record', cefr: 'C1', meaning: 'said so that it is officially noted', example: "For the record, I'll take it to the ombudsman.", alternative: 'let it be noted that (C2)' },
        ],
      },
      {
        id: 'l-c2-board',
        fn: 'transactional',
        theme: 'Tech',
        title: 'Pitching to the Board',
        rate: 1.15,
        script: `Chair: You have ten minutes, Ms. Demir. The floor is yours.
Demir: Thank you. I'll be brief, since I gather patience is the one [resource] this board is always short of. We're asking for four hundred thousand to rebuild the payments platform.
Member: That's a considerable sum for something that, as far as I can tell, already [works].
Demir: It works in the sense that a bridge held together with tape works. Last quarter alone, we lost eleven hours to [outages], which by our estimate cost us around six hundred thousand in failed transactions.
Member: So the argument is that the project pays for [itself].
Demir: Within a year, conservatively. I'd also gently point out that our two largest competitors have already [migrated], and our clients have noticed.
Chair: And if we were to approve half now and half on delivery of the first [phase]?
Demir: I could live with that, provided the first tranche covers the security audit.`,
        questions: [
          { id: 1, q: 'What does Demir imply with her opening remark about patience?', options: ['The board is usually impatient.', 'The board is generous with money.', 'She needs more than ten minutes.'], answer: 0 },
          { id: 2, q: 'Why does Demir compare the platform to a bridge held together with tape?', options: ['to show that it is new', 'to suggest it works but is fragile', 'to praise its design'], answer: 1 },
          { id: 3, q: 'What compromise does the chair propose?', options: ['funding the whole project now', 'funding it in two stages', 'rejecting the project'], answer: 1 },
        ],
        vocab: [
          { word: 'the floor is yours', cefr: 'C1', meaning: 'you may now speak to the meeting', example: 'You have ten minutes. The floor is yours.', alternative: 'over to you (B2)' },
          { word: 'pay for itself', cefr: 'C1', meaning: 'save or earn as much as it costs', example: 'The project will pay for itself within a year.', alternative: 'recoup its costs (C2)' },
          { word: 'tranche', cefr: 'C2', meaning: 'one part of a larger sum paid in stages', example: 'The first tranche covers the security audit.', alternative: 'installment (B2)' },
        ],
      },
      {
        id: 'l-c2-dinner',
        fn: 'interactional',
        theme: 'Culture',
        title: 'Dinner Party Banter',
        rate: 1.15,
        script: `Host: Ah, Emre, you made it! And only forty minutes late. That must be a personal [best].
Emre: I'll have you know I was ready an hour ago. The traffic, however, had other [plans].
Host: Of course it did. Ferda, have you met Emre? He's the friend I warned you about.
Ferda: Warned? I was told you were "[charming], in small doses."
Emre: High praise indeed. I'm having it printed on my business cards.
Host: Ignore him. He's been insufferable ever since his novel got one good [review].
Emre: Two, actually. Though, to be fair, one was from my mother, which may [compromise] its objectivity.
Ferda: I read it, as it happens. The novel, not your mother's review. I thought it was rather wonderful.
Emre: Well, now I'm [speechless], which, as our host will tell you, is a first.`,
        questions: [
          { id: 1, q: 'What is the host implying with "That must be a personal best"?', options: ['Emre is usually even later.', 'Emre is a good runner.', 'Emre arrived early.'], answer: 0 },
          { id: 2, q: '"Charming, in small doses" suggests that Emre is…', options: ['pleasant only for short periods', 'always charming', 'very shy'], answer: 0 },
          { id: 3, q: "How does Emre react to Ferda's compliment?", options: ['He is genuinely lost for words, which is unusual for him.', 'He disagrees with her.', 'He becomes angry.'], answer: 0 },
        ],
        vocab: [
          { word: "I'll have you know", cefr: 'C2', meaning: 'used to correct someone, often with mock offense', example: "I'll have you know I was ready an hour ago.", alternative: 'for your information (B2)' },
          { word: 'in small doses', cefr: 'C1', meaning: 'in limited amounts', example: 'He is charming, in small doses.', alternative: 'in moderation (B2)' },
          { word: 'insufferable', cefr: 'C2', meaning: 'too proud or annoying to bear', example: "He's been insufferable since the review.", alternative: 'unbearable (B2)' },
        ],
      },
      {
        id: 'l-c2-toast',
        fn: 'interactional',
        theme: 'Daily life',
        title: "The Best Man's Toast",
        rate: 1.15,
        script: `Arda: Good evening, everyone. For those who don't know me, I'm Arda, and I've had the dubious [privilege] of being Kaan's friend for twenty-two years.
Arda: When Kaan told me he'd met someone, I was, naturally, [skeptical]. This is a man who once spent three weeks choosing a kettle.
Arda: But then I met Nur, and within five minutes I understood. She's kind, she's brilliant, and, crucially, she [laughs] at his jokes. Some of them, anyway.
Arda: Kaan, you've always been the most [loyal] person I know. When my father was ill, you drove six hours every weekend without being asked, and you never once mentioned it. I'm mentioning it now. Sorry.
Arda: Nur, you're getting a man who will [deliberate] endlessly over the small things, and never hesitate over the ones that matter.
Arda: So, please, raise your glasses. To Kaan and Nur, and to many years of [kettles] chosen together.`,
        questions: [
          { id: 1, q: 'Why does Arda mention the kettle?', options: ['to show Kaan agonizes over small decisions', 'to show Kaan loves tea', 'to describe a wedding gift'], answer: 0 },
          { id: 2, q: "What does the story about Arda's father reveal?", options: ["Kaan's quiet loyalty", "Kaan's love of driving", "Arda's own illness"], answer: 0 },
          { id: 3, q: 'The overall tone of the toast is…', options: ['teasing but deeply affectionate', 'formal and distant', 'bitter'], answer: 0 },
        ],
        vocab: [
          { word: 'dubious privilege', cefr: 'C2', meaning: 'an honor that is (jokingly) not really an honor', example: "I've had the dubious privilege of being his friend.", alternative: 'questionable honor (C1)' },
          { word: 'deliberate', cefr: 'C2', meaning: '(verb) think about something carefully and at length', example: 'He will deliberate endlessly over small things.', alternative: 'agonize over (C1)' },
          { word: 'raise your glasses', cefr: 'C1', meaning: 'invitation to drink a toast', example: 'Please raise your glasses to the couple.', alternative: 'propose a toast (B2)' },
        ],
      },
      {
        id: 'l-c2-colorize',
        fn: 'evaluative',
        theme: 'Culture',
        title: 'Panel: Should Old Films Be Colorized?',
        rate: 1.15,
        script: `Moderator: Our question tonight: is digitally colorizing classic black-and-white films an act of restoration or [vandalism]? Professor Aksoy?
Aksoy: Vandalism, I'm afraid, albeit well-intentioned. The cinematographers lit those scenes for black and white. Adding color doesn't restore their work; it [overwrites] it.
Moderator: Lara, you've worked on several colorization projects.
Lara: I have, and I'd push back on that, gently. No one's burning the originals. If a colorized version draws a younger audience who'd never otherwise watch a film from 1950, surely that's a [gain]?
Aksoy: A gain in audience, perhaps. But they'd be watching a film that, in any meaningful sense, never [existed].
Lara: One could say the same of every subtitled film. Translation is always a kind of [betrayal], and yet we don't refuse to do it.
Aksoy: Touché. Though subtitles, at least, don't pretend to be the [original].`,
        questions: [
          { id: 1, q: "What is Professor Aksoy's main objection?", options: ['Colorization is too expensive.', 'It replaces the artistic choices of the original.', 'Young people dislike old films.'], answer: 1 },
          { id: 2, q: 'How does Lara use the comparison with subtitles?', options: ['to argue that all adaptation involves some loss', 'to criticize subtitles', 'to agree with Aksoy'], answer: 0 },
          { id: 3, q: 'What does Aksoy\'s "Touché" signal?', options: ['He admits the point is clever before replying.', 'He completely changes his mind.', 'He is offended.'], answer: 0 },
        ],
        vocab: [
          { word: 'albeit', cefr: 'C2', meaning: 'although (formal, before an adjective or phrase)', example: 'Vandalism, albeit well-intentioned.', alternative: 'though (B1)' },
          { word: 'push back on', cefr: 'C1', meaning: 'resist or challenge an idea', example: "I'd push back on that, gently.", alternative: 'take issue with (C1)' },
          { word: 'touché', cefr: 'C2', meaning: 'you have made a good point against me', example: 'Touché. Though subtitles don\'t pretend to be the original.', alternative: 'fair point (B2)' },
        ],
      },
      {
        id: 'l-c2-smartcity',
        fn: 'evaluative',
        theme: 'Tech',
        title: 'Two Critics on the Smart City',
        rate: 1.15,
        script: `Presenter: The new smart district opened last month to a great deal of fanfare. Selim, Hannah, has it lived up to the [hype]?
Selim: Well, the streetlights now dim when nobody's around, which is genuinely [efficient]. They also dim when somebody is around, which is less so.
Hannah: I'm rather more [sympathetic]. Teething problems are inevitable. The traffic data alone has cut congestion by a fifth.
Selim: Undeniably. Though one does wonder whether residents fully [appreciate] how much of that data is about them.
Hannah: That's a fair concern, but hardly a new one. Your phone knows far more about you than any lamppost.
Selim: True, but I can switch my phone off. I've yet to find the off switch for a [sidewalk].
Presenter: So, your verdict?
Selim: Impressive engineering in search of a [purpose]. Hannah's, I suspect, will be more charitable.`,
        questions: [
          { id: 1, q: "What is Selim's tone when he talks about the streetlights?", options: ['ironic', 'enthusiastic', 'neutral'], answer: 0 },
          { id: 2, q: 'What benefit does Hannah point to?', options: ['lower energy bills', 'less traffic congestion', 'cheaper housing'], answer: 1 },
          { id: 3, q: "What is Selim's deeper concern beyond the technical problems?", options: ['the cost', 'privacy and data collection', 'the design of the buildings'], answer: 1 },
        ],
        vocab: [
          { word: 'live up to the hype', cefr: 'C1', meaning: 'be as good as people said it would be', example: 'Has the smart district lived up to the hype?', alternative: 'meet expectations (B2)' },
          { word: 'teething problems', cefr: 'C1', meaning: 'small problems at the start of something new', example: 'Teething problems are inevitable.', alternative: 'growing pains (C1)' },
          { word: 'in search of a purpose', cefr: 'C2', meaning: '(ironic) impressive but without a clear reason to exist', example: 'Impressive engineering in search of a purpose.', alternative: 'a solution looking for a problem (C2)' },
        ],
      },
    ],
  },
};
