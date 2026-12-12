// Batch 3: the home-timeline capstone, drawn on an empty board in the guided flow's Draw step.
// Intent is fixed here, before drawing.
const held = (s, t) => (s + t) % 3 === 0;
const T = { kit: 0, freehand: 1, messy: 2, tempting: 3 };
const HT = 'ddia-1e.1.home-timeline';
const mk = (id, style, rest) => ({ id, scenario: HT, style, heldOut: held(6, T[style]), ...rest });

// The hybrid design (the scenario's reference 3), shared by kit, freehand and messy.
const hybridEdges = (via, extra = {}) => [
  { from: 'client', to: 'lb', via: [via.a1] },
  { from: 'lb', to: 'app', via: [via.a2] },
  { from: 'app', to: 'cache', ops: ['home_timeline'], fanout: 2, via: [via.a3] },
  { from: 'app', to: 'db', ops: ['home_timeline'], missOf: 'cache', via: [via.a4] },
  { from: 'app', to: 'db', ops: ['post_tweet', 'celebrity_post'], via: [via.a5] },
  { from: 'app', to: 'queue', ops: ['post_tweet', 'celebrity_post'], via: [via.a6] },
  { from: 'queue', to: 'worker', ops: ['post_tweet', 'celebrity_post'], via: [via.a9] },
  { from: 'worker', to: 'cache', ops: ['post_tweet'], fanout: 30, via: [via.a7], ...extra },
  { from: 'worker', to: 'cache', ops: ['celebrity_post'], fanout: 1, via: [via.a8] },
];
const v = { a1: 'a1', a2: 'a2', a3: 'a3', a4: 'a4', a5: 'a5', a6: 'a6', a7: 'a7', a8: 'a8', a9: 'a9' };

export const specs = [
  mk('home-timeline-kit', 'kit', {
    ops: [
      { k: 'kit', key: 'client', type: 'client', at: [140, 420], label: 'Browsers and apps' },
      { k: 'kit', key: 'lb', type: 'load_balancer', at: [400, 420], params: { Instances: 2 } },
      { k: 'kit', key: 'app', type: 'app_server', at: [660, 420], label: 'App servers', params: { Instances: 20, 'Workers per instance': 8 } },
      { k: 'kit', key: 'cache', type: 'cache', at: [1000, 180], label: 'Timeline cache', params: { Instances: 6 } },
      { k: 'kit', key: 'db', type: 'database', at: [1000, 700], label: 'Tweet and follow store', params: { Shards: 8, 'Workers per instance': 4 } },
      { k: 'kit', key: 'queue', type: 'queue', at: [1300, 440], label: 'Fan-out queue', params: { Partitions: 12, Consumers: 16 } },
      { k: 'kit', key: 'worker', type: 'worker', at: [1480, 180], label: 'Fan-out workers', params: { Instances: 4, 'Workers per instance': 16 } },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'cache', label: 'read timeline (2 shards)', offset: [-20, 0] },
      { k: 'arrow', key: 'a4', from: 'app', to: 'db', label: 'miss', offset: [-30, 0] },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'post', offset: [30, 0] },
      { k: 'arrow', key: 'a6', from: 'app', to: 'queue', label: 'post' },
      { k: 'arrow', key: 'a9', from: 'queue', to: 'worker' },
      { k: 'arrow', key: 'a7', from: 'worker', to: 'cache', label: 'x30 followers', offset: [0, -25] },
      { k: 'arrow', key: 'a8', from: 'worker', to: 'cache', label: 'celebrity: x1', offset: [0, 25] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Browsers and apps' },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer', params: { instances: 2 } },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 20, concurrency: 8 } },
        { key: 'cache', type: 'cache', label: 'Timeline cache', params: { instances: 6 } },
        { key: 'db', type: 'database', label: 'Tweet and follow store', params: { shards: 8, concurrency: 4 } },
        { key: 'queue', type: 'queue', label: 'Fan-out queue', params: { partitions: 12, consumers: 16 } },
        { key: 'worker', type: 'worker', label: 'Fan-out workers', params: { instances: 4, concurrency: 16 } },
      ],
      edges: hybridEdges(v),
      why: 'Hybrid: posts fan out to followers\' cached timelines, except celebrities, whose posts are merged in at read time.',
    },
  }),
  mk('home-timeline-freehand', 'freehand', {
    clear: true,
    ops: [
      { k: 'rect', key: 'client', at: [60, 400, 150, 80], label: 'Users' },
      { k: 'rect', key: 'lb', at: [290, 400, 130, 80], label: 'LB' },
      { k: 'rect', key: 'app', at: [500, 390, 180, 100], label: 'App servers\nx20' },
      { k: 'rect', key: 'cache', at: [860, 140, 220, 90], label: 'Timeline cache\n(Redis x6)' },
      { k: 'rect', key: 'db', at: [860, 660, 220, 90], label: 'Tweets DB\n8 shards' },
      { k: 'rect', key: 'queue', at: [1150, 400, 170, 80], label: 'Fan-out queue' },
      { k: 'rect', key: 'worker', at: [1400, 140, 190, 90], label: 'Fan-out workers' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'cache', label: 'get timeline', offset: [-20, 0] },
      { k: 'arrow', key: 'a4', from: 'app', to: 'db', label: 'cache miss', offset: [-30, 0] },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'write tweet', offset: [30, 0] },
      { k: 'arrow', key: 'a6', from: 'app', to: 'queue', label: 'new tweet' },
      { k: 'arrow', key: 'a9', from: 'queue', to: 'worker' },
      { k: 'arrow', key: 'a7', from: 'worker', to: 'cache', label: 'push to 30', offset: [0, -25] },
      { k: 'arrow', key: 'a8', from: 'worker', to: 'cache', label: 'celebs: skip push', offset: [0, 25] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Users' },
        { key: 'lb', type: 'load_balancer', label: 'LB' },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 20 } },
        { key: 'cache', type: 'cache', label: 'Timeline cache', params: { instances: 6 } },
        { key: 'db', type: 'database', label: 'Tweets DB', params: { shards: 8 } },
        { key: 'queue', type: 'queue', label: 'Fan-out queue' },
        { key: 'worker', type: 'worker', label: 'Fan-out workers' },
      ],
      edges: hybridEdges(v),
      why: 'The hybrid design as plain boxes: the read fan-out of 2 is not drawn, only "get timeline".',
    },
  }),
  mk('home-timeline-messy', 'messy', {
    clear: true,
    ops: [
      { k: 'text', key: 'title', at: [140, 60], text: 'Home timeline (Twitter-ish), 6k rps' },
      { k: 'rect', key: 'client', at: [60, 400, 130, 80], label: 'web/app' },
      { k: 'rect', key: 'lb', at: [260, 400, 110, 80], label: 'lb' },
      { k: 'rect', key: 'app', at: [450, 400, 140, 80], label: 'api' },
      { k: 'dup', key: 'app2', of: 'app' },
      { k: 'rect', key: 'cache', at: [820, 160, 170, 80], label: 'timelines' },
      { k: 'rect', key: 'db', at: [820, 660, 170, 80], label: 'tweets' },
      { k: 'rect', key: 'queue', at: [1120, 400, 150, 80], label: 'fanout' },
      { k: 'rect', key: 'worker', at: [1290, 160, 150, 80], label: 'pushers' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app', short: 22 },
      { k: 'arrow', key: 'ret', from: 'app', to: 'lb', offset: [0, 28], label: 'json' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'cache', offset: [-20, 0] },
      { k: 'line', key: 'a4', from: 'app', to: 'db', offset: [-30, 0] },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'post', offset: [30, 0] },
      { k: 'arrow', key: 'a6', from: 'app', to: 'queue', label: 'post' },
      { k: 'arrow', key: 'a9', from: 'queue', to: 'worker' },
      { k: 'arrow', key: 'a7', from: 'worker', to: 'cache', label: 'avg 75 followers', offset: [0, -22] },
      { k: 'arrow', key: 'a8', from: 'worker', to: 'cache', label: 'celebs', offset: [0, 22] },
      { k: 'text', key: 'legend', at: [1000, 880], text: 'line = read on miss' },
      { k: 'text', key: 'note', at: [60, 880], text: 'reads:posts ~ 40:1\ncelebs merged at read time' },
      // The frame goes on last, around what is already drawn, as people tidy up.
      { k: 'frame', key: 'frame', at: [780, 110, 700, 680] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'web/app' },
        { key: 'lb', type: 'load_balancer', label: 'lb' },
        { key: 'app', type: 'app_server', label: 'api', params: { instances: 2 }, copies: ['app2'] },
        { key: 'cache', type: 'cache', label: 'timelines' },
        { key: 'db', type: 'database', label: 'tweets' },
        { key: 'queue', type: 'queue', label: 'fanout' },
        { key: 'worker', type: 'worker', label: 'pushers' },
      ],
      edges: hybridEdges(v, { fanout: 75 }),
      ignore: ['title', 'note', 'legend', 'frame', 'ret'],
      why: 'Hybrid in shorthand: the push labelled with the average follower count (75), the miss read drawn as a line explained by a legend, a copied api box, a reply arrow.',
    },
  }),
  mk('home-timeline-tempting', 'tempting', {
    clear: true,
    ops: [
      { k: 'rect', key: 'client', at: [80, 380, 160, 80], label: 'Browsers and apps' },
      { k: 'rect', key: 'lb', at: [330, 380, 150, 80], label: 'Load balancer' },
      { k: 'rect', key: 'app', at: [570, 370, 190, 100], label: 'App servers\n20 of them' },
      { k: 'rect', key: 'db', at: [880, 370, 220, 100], label: 'Tweet + follow store\n8 shards' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'db', label: 'timeline: query 10 shards', offset: [0, -20] },
      { k: 'arrow', key: 'a4', from: 'app', to: 'db', label: 'post', offset: [0, 25] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Browsers and apps' },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer' },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 20 } },
        { key: 'db', type: 'database', label: 'Tweet + follow store', params: { shards: 8 } },
      ],
      edges: [
        { from: 'client', to: 'lb', via: ['a1'] },
        { from: 'lb', to: 'app', via: ['a2'] },
        { from: 'app', to: 'db', ops: ['home_timeline'], fanout: 10, via: ['a3'] },
        { from: 'app', to: 'db', ops: ['post_tweet', 'celebrity_post'], via: ['a4'] },
      ],
      why: 'Fan-out on read: every timeline read queries the followed accounts in the store, which should fail the timeline p99.',
    },
  }),
];
