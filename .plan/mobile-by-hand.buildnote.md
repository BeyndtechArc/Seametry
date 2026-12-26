Surface:     Mobile (Expo, iOS and Android)
Template:    First run, new: five drawn scenes; and Today, in its first form (the water, the hours
             ahead, an empty basket)
Question:    First run: what does Seametry check before I sign? Today: how much can move at once, and when does that change?
Sections:    First run: who can stop the token, whether prices agree, how much one order can move, what a freeze reaches,
             that the wallet comes last. Today: the water now, the hours ahead, what a sample order needs, the basket, one action
Components:  First run, Soft button, Water (all three added to components.md)
Data:        None from the network. Every figure is a sample and Today says so beside the drawing. The market's hours are
             worked out from the phone's clock in New York time. "Check a stock" opens the Allocation, unchanged, at /allocation
States:      First run: drawing loading (the words and the action stand, and an early press is kept), drawing failed (said in
             words, the action still works), reduced motion (every scene lands in its final state). Today: drawn, failed
             (the reading stands without it), basket empty. The Allocation keeps its own states
Ceremony:    none. The spirit level comes to rest at the end of the first run, and nothing is claimed as passed
Names:       Low water, Rising, High water, Falling; Check the price; Check the depth; Pour a basket; Get it level;
             Open Seametry; Check a stock; Skip
Assumptions: Storm, 26 December 2026: the by-hand direction, its own colours (tokens under engraving), the soft button, that
             no picture has to be touched, the hand at rest with one moving finger, a title whose second line runs a little
             longer, a sentence whose second line is shorter, a river with no title, and the spirit level as the last scene.
             A picture nobody touches stirs a few times and then rests. This is an exception to foundations.md section 8 and
             is recorded there with its limits.
             The drawings are one fragment shader on expo-gl rather than Skia. Its lines are kept sharp by screen
             derivatives, which Skia's runtime shaders do not offer, and the approved prototype runs
             the same source. Nothing here is an animation library; the type around the drawing moves with Reanimated.
             Newsreader and Inter Tight stand in for Sentient and Switzer on these two screens, because the licence forbids
             committing those two (clients/web/fonts/README.md). The rest of the app keeps its system faces.
             Draft pull request 89 adds a different first visit to the same route, so only one of the two can merge.
             Not run on a phone yet: the browser preview was walked at four sizes, and the iOS and Android bundles build.
