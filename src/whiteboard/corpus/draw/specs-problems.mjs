// Batch 2: the three problems. Kit and tempting edit the problem's own start design, as a learner
// would; freehand and messy clear the board and draw it again. Intent is fixed here, before drawing.
const held = (s, t) => (s + t) % 3 === 0;
const S = { 'one-database-melts': 3, 'cache-goes-down': 4, 'burst-you-cannot-absorb': 5 };
const T = { kit: 0, freehand: 1, messy: 2, tempting: 3 };
const mk = (id, scenario, style, rest) => ({ id, scenario, style, heldOut: held(S[scenario], T[style]), ...rest });
const ODM = 'one-database-melts', CGD = 'cache-goes-down', BRS = 'burst-you-cannot-absorb';
const chain = [
  { from: 'client', to: 'lb', via: ['a1'] },
  { from: 'lb', to: 'app', via: ['a2'] },
];
// cache-goes-down's own page is a prediction question with a read-only board (Lead, 11 Dec 2026).
const ON_ODM = "Drawn on the one-database-melts board: cache-goes-down's own page has no board to draw on.";
const place = (pos) => Object.entries(pos).map(([key, at]) => ({ k: 'place', key, at }));

export const specs = [
  // ---------------- one database melts ----------------
  mk('one-database-melts-kit', ODM, 'kit', {
    start: { client: 'Shoppers', lb: 'Load balancer', app: 'App servers', db: 'Shop database' },
    startEdges: { a1: 'e_client_lb', a2: 'e_lb_app', a3: 'e_app_db' },
    ops: [
      ...place({ client: [160, 400], lb: [440, 400], app: [720, 400], db: [1060, 580] }),
      { k: 'kit', key: 'cache', type: 'cache', at: [1060, 200], label: 'Product cache', params: { Instances: 2, 'Hit rate': 0.9 } },
      { k: 'labelArrow', key: 'a3', label: 'orders' },
      { k: 'arrow', key: 'a4', from: 'app', to: 'cache', label: 'product pages' },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'on a miss', offset: [0, -40] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Shoppers' },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer', params: { instances: 2 } },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 4, concurrency: 8, serviceMs: 4 } },
        { key: 'cache', type: 'cache', label: 'Product cache', params: { instances: 2, hitRate: 0.9 } },
        { key: 'db', type: 'database', label: 'Shop database', params: { concurrency: 1, serviceMs: 1.25 } },
      ],
      edges: [
        ...chain,
        { from: 'app', to: 'cache', ops: ['view_product'], via: ['a4'] },
        { from: 'app', to: 'db', ops: ['view_product'], missOf: 'cache', via: ['a5'] },
        { from: 'app', to: 'db', ops: ['place_order'], via: ['a3'] },
      ],
      why: 'Cache-aside added to the start design: page views read the cache and fall back to the database; orders go straight to it.',
    },
  }),
  mk('one-database-melts-freehand', ODM, 'freehand', {
    clear: true,
    ops: [
      { k: 'rect', key: 'client', at: [80, 360, 160, 80], label: 'Shoppers' },
      { k: 'rect', key: 'lb', at: [330, 360, 150, 80], label: 'LB' },
      { k: 'rect', key: 'app', at: [570, 360, 190, 80], label: 'App servers x4' },
      { k: 'rect', key: 'db', at: [860, 345, 210, 110], label: 'Shop DB\nsharded 3 ways' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb', label: 'HTTPS' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'db', label: 'views + orders' },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Shoppers' },
        { key: 'lb', type: 'load_balancer', label: 'LB' },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 4 } },
        { key: 'db', type: 'database', label: 'Shop DB', params: { shards: 3 } },
      ],
      edges: [...chain, { from: 'app', to: 'db', ops: ['view_product', 'place_order'], via: ['a3'] }],
      why: 'Split the shop database three ways so each part takes a third of the load.',
    },
  }),
  mk('one-database-melts-messy', ODM, 'messy', {
    clear: true,
    ops: [
      { k: 'text', key: 'title', at: [140, 60], text: 'Evening sale fix' },
      { k: 'rect', key: 'client', at: [80, 380, 140, 80], label: 'browser' },
      { k: 'rect', key: 'lb', at: [300, 380, 120, 80], label: 'LB' },
      { k: 'rect', key: 'app', at: [540, 380, 150, 80], label: 'app x4' },
      { k: 'rect', key: 'db', at: [880, 370, 150, 90], label: 'DB' },
      { k: 'dup', key: 'db2', of: 'db' },
      { k: 'dup', key: 'db3', of: 'db2' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'line', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'ret', from: 'lb', to: 'client', offset: [0, 28], label: 'html' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'db', short: 22 },
      { k: 'text', key: 'note', at: [80, 820], text: '900 req/s, 9 in 10 are views\nreads spread over the copies' },
      // The frame goes on last, around what is already drawn, as people tidy up.
      { k: 'frame', key: 'frame', at: [480, 140, 760, 600] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'browser' },
        { key: 'lb', type: 'load_balancer', label: 'LB' },
        { key: 'app', type: 'app_server', label: 'app', params: { instances: 4 } },
        { key: 'db', type: 'database', label: 'DB', params: { replicas: 3 }, copies: ['db2', 'db3'] },
      ],
      edges: [...chain, { from: 'app', to: 'db', ops: ['view_product', 'place_order'], via: ['a3'] }],
      ignore: ['title', 'note', 'frame', 'ret'],
      why: 'Read replicas drawn as three stacked copies of the database, with a line for the LB link, an arrow short of the database, a reply arrow, a frame, a title and a note.',
    },
  }),
  mk('one-database-melts-tempting', ODM, 'tempting', {
    start: { client: 'Shoppers', lb: 'Load balancer', app: 'App servers', db: 'Shop database' },
    startEdges: { a1: 'e_client_lb', a2: 'e_lb_app', a3: 'e_app_db' },
    ops: [{ k: 'params', key: 'app', params: { Instances: 12 } }],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Shoppers' },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer', params: { instances: 2 } },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 12, concurrency: 8, serviceMs: 4 } },
        { key: 'db', type: 'database', label: 'Shop database', params: { concurrency: 1, serviceMs: 1.25 } },
      ],
      edges: [...chain, { from: 'app', to: 'db', via: ['a3'] }],
      why: 'Three times the app servers, same one database: should still fail the page p99.',
    },
  }),

  // ---------------- cache goes down ----------------
  mk('cache-goes-down-kit', CGD, 'kit', {
    board: ODM,
    clear: true,
    ops: [
      { k: 'kit', key: 'client', type: 'client', at: [160, 400], label: 'Readers' },
      { k: 'kit', key: 'lb', type: 'load_balancer', at: [440, 400], params: { Instances: 2 } },
      { k: 'kit', key: 'app', type: 'app_server', at: [720, 400], label: 'App servers', params: { Instances: 4, 'Workers per instance': 8 } },
      { k: 'kit', key: 'cache', type: 'cache', at: [1080, 200], label: 'Article cache', params: { Instances: 2, 'Hit rate': 0.9 } },
      { k: 'kit', key: 'db', type: 'database', at: [1080, 620], label: 'Articles database', params: { 'Workers per instance': 1, Replicas: 4 } },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'cache', label: 'read article' },
      { k: 'arrow', key: 'a4', from: 'app', to: 'db', label: 'miss', offset: [-30, 0] },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'save comment', offset: [30, 0] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Readers' },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer', params: { instances: 2 } },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 4, concurrency: 8 } },
        { key: 'cache', type: 'cache', label: 'Article cache', params: { instances: 2, hitRate: 0.9 } },
        { key: 'db', type: 'database', label: 'Articles database', params: { concurrency: 1, replicas: 4 } },
      ],
      edges: [
        ...chain,
        { from: 'app', to: 'cache', ops: ['read_article'], via: ['a3'] },
        { from: 'app', to: 'db', ops: ['read_article'], missOf: 'cache', via: ['a4'] },
        { from: 'app', to: 'db', ops: ['save_comment'], via: ['a5'] },
      ],
      why: 'Give the database room for every read with four replicas, so a cache restart only slows the misses. ' + ON_ODM,
    },
  }),
  mk('cache-goes-down-freehand', CGD, 'freehand', {
    board: ODM,
    clear: true,
    ops: [
      { k: 'rect', key: 'client', at: [80, 380, 150, 80], label: 'Readers' },
      { k: 'rect', key: 'lb', at: [320, 380, 140, 80], label: 'Load balancer' },
      { k: 'rect', key: 'app', at: [550, 380, 170, 80], label: 'App x4' },
      { k: 'rect', key: 'cache', at: [860, 160, 190, 80], label: 'Redis articles' },
      { k: 'rect', key: 'db', at: [860, 560, 190, 100], label: 'Articles DB\n3 shards' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'cache', label: 'read article' },
      { k: 'arrow', key: 'a4', from: 'app', to: 'db', label: 'miss', offset: [-30, 0] },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'save comment', offset: [30, 10] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Readers' },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer' },
        { key: 'app', type: 'app_server', label: 'App', params: { instances: 4 } },
        { key: 'cache', type: 'cache', label: 'Redis articles' },
        { key: 'db', type: 'database', label: 'Articles DB', params: { shards: 3 } },
      ],
      edges: [
        ...chain,
        { from: 'app', to: 'cache', ops: ['read_article'], via: ['a3'] },
        { from: 'app', to: 'db', ops: ['read_article'], missOf: 'cache', via: ['a4'] },
        { from: 'app', to: 'db', ops: ['save_comment'], via: ['a5'] },
      ],
      why: 'Cache-aside kept, the database split three ways so it can take every read while the cache is down.' + ' ' + ON_ODM,
    },
  }),
  mk('cache-goes-down-messy', CGD, 'messy', {
    board: ODM,
    clear: true,
    ops: [
      { k: 'text', key: 'title', at: [140, 60], text: 'What if redis restarts?' },
      { k: 'rect', key: 'client', at: [80, 380, 140, 80], label: 'readers' },
      { k: 'rect', key: 'lb', at: [300, 380, 120, 80], label: 'lb' },
      { k: 'rect', key: 'app', at: [500, 380, 150, 80], label: 'web' },
      { k: 'rect', key: 'cache', at: [820, 160, 150, 80], label: 'redis' },
      { k: 'rect', key: 'db', at: [820, 560, 150, 80], label: 'mysql' },
      { k: 'dup', key: 'db2', of: 'db' },
      { k: 'dup', key: 'db3', of: 'db2' },
      { k: 'dup', key: 'db4', of: 'db3' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app', short: 22 },
      { k: 'arrow', key: 'a3', from: 'app', to: 'cache', label: 'get' },
      { k: 'arrow', key: 'ret', from: 'cache', to: 'app', offset: [28, 0], label: 'hit' },
      { k: 'line', key: 'a4', from: 'app', to: 'db', offset: [-24, 0] },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'comments', offset: [24, 0] },
      { k: 'text', key: 'legend', at: [1000, 860], text: 'line = fallback read' },
      { k: 'text', key: 'note', at: [80, 860], text: 'db sized for misses only (~1 in 10)' },
      // The frame goes on last, around what is already drawn, as people tidy up.
      { k: 'frame', key: 'frame', at: [760, 100, 520, 720] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'readers' },
        { key: 'lb', type: 'load_balancer', label: 'lb' },
        { key: 'app', type: 'app_server', label: 'web' },
        { key: 'cache', type: 'cache', label: 'redis' },
        { key: 'db', type: 'database', label: 'mysql', params: { replicas: 4 }, copies: ['db2', 'db3', 'db4'] },
      ],
      edges: [
        ...chain,
        { from: 'app', to: 'cache', ops: ['read_article'], via: ['a3'] },
        { from: 'app', to: 'db', ops: ['read_article'], missOf: 'cache', via: ['a4'] },
        { from: 'app', to: 'db', ops: ['save_comment'], via: ['a5'] },
      ],
      ignore: ['title', 'note', 'legend', 'frame', 'ret'],
      why: 'Replicas as four stacked copies; the fallback read drawn as a line and explained by a legend; a hit arrow drawn back from the cache.' + ' ' + ON_ODM,
    },
  }),
  mk('cache-goes-down-tempting', CGD, 'tempting', {
    board: ODM,
    clear: true,
    ops: [
      { k: 'kit', key: 'client', type: 'client', at: [160, 400], label: 'Readers' },
      { k: 'kit', key: 'lb', type: 'load_balancer', at: [440, 400], params: { Instances: 2 } },
      { k: 'kit', key: 'app', type: 'app_server', at: [720, 400], label: 'App servers', params: { Instances: 4, 'Workers per instance': 8 } },
      { k: 'kit', key: 'cache', type: 'cache', at: [1080, 200], label: 'Article cache', params: { Instances: 4, 'Hit rate': 0.9 } },
      { k: 'kit', key: 'db', type: 'database', at: [1080, 620], label: 'Articles database', params: { 'Workers per instance': 1 } },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'cache', label: 'read article' },
      { k: 'arrow', key: 'a4', from: 'app', to: 'db', label: 'miss', offset: [-30, 0] },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'save comment', offset: [30, 0] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Readers' },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer', params: { instances: 2 } },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 4, concurrency: 8 } },
        { key: 'cache', type: 'cache', label: 'Article cache', params: { instances: 4, hitRate: 0.9 } },
        { key: 'db', type: 'database', label: 'Articles database', params: { concurrency: 1 } },
      ],
      edges: [
        ...chain,
        { from: 'app', to: 'cache', ops: ['read_article'], via: ['a3'] },
        { from: 'app', to: 'db', ops: ['read_article'], missOf: 'cache', via: ['a4'] },
        { from: 'app', to: 'db', ops: ['save_comment'], via: ['a5'] },
      ],
      why: 'More cache servers: the restart takes them all down at once, so reads should still slow past 100 ms. ' + ON_ODM,
    },
  }),
  mk('burst-you-cannot-absorb-kit', BRS, 'kit', {
    start: { client: "Fans' browsers", lb: 'Load balancer', app: 'App servers', db: 'Orders database' },
    startEdges: { a1: 'e_client_lb', a2: 'e_lb_app', a3: 'e_app_db' },
    ops: [
      ...place({ client: [160, 400], lb: [440, 400], app: [720, 400], db: [1080, 400] }),
      { k: 'kit', key: 'q', type: 'queue', at: [720, 700], label: 'Order queue', params: { Partitions: 4, Consumers: 4 } },
      { k: 'kit', key: 'w', type: 'worker', at: [1080, 700], label: 'Order workers', params: { Instances: 2, 'Workers per instance': 2 } },
      { k: 'labelArrow', key: 'a3', label: 'view event' },
      { k: 'arrow', key: 'a4', from: 'app', to: 'q', label: 'buy' },
      { k: 'arrow', key: 'a5', from: 'q', to: 'w' },
      { k: 'arrow', key: 'a6', from: 'w', to: 'db' },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: "Fans' browsers" },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer', params: { instances: 2 } },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 4, concurrency: 8, serviceMs: 4 } },
        { key: 'q', type: 'queue', label: 'Order queue', params: { partitions: 4, consumers: 4 } },
        { key: 'w', type: 'worker', label: 'Order workers', params: { instances: 2, concurrency: 2 } },
        { key: 'db', type: 'database', label: 'Orders database', params: { concurrency: 2, serviceMs: 2 } },
      ],
      edges: [
        ...chain,
        { from: 'app', to: 'db', ops: ['view_event'], via: ['a3'] },
        { from: 'app', to: 'q', ops: ['buy_ticket'], via: ['a4'] },
        { from: 'q', to: 'w', via: ['a5'] },
        { from: 'w', to: 'db', via: ['a6'] },
      ],
      why: 'Orders go on a queue and two workers write them at the pace the database can take.',
    },
  }),
  mk('burst-you-cannot-absorb-freehand', BRS, 'freehand', {
    clear: true,
    ops: [
      { k: 'rect', key: 'client', at: [60, 380, 150, 80], label: 'Fans' },
      { k: 'rect', key: 'lb', at: [280, 380, 130, 80], label: 'LB' },
      { k: 'rect', key: 'rl', at: [490, 370, 180, 100], label: 'Rate limiter\n800 req/s' },
      { k: 'rect', key: 'app', at: [750, 380, 160, 80], label: 'App x4' },
      { k: 'rect', key: 'db', at: [990, 380, 170, 80], label: 'Orders DB' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'rl' },
      { k: 'arrow', key: 'a3', from: 'rl', to: 'app', label: 'allowed' },
      { k: 'arrow', key: 'a4', from: 'app', to: 'db', label: 'orders, event reads' },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'Fans' },
        { key: 'lb', type: 'load_balancer', label: 'LB' },
        { key: 'rl', type: 'rate_limiter', label: 'Rate limiter', params: { rps: 800 } },
        { key: 'app', type: 'app_server', label: 'App', params: { instances: 4 } },
        { key: 'db', type: 'database', label: 'Orders DB' },
      ],
      edges: [
        { from: 'client', to: 'lb', via: ['a1'] },
        { from: 'lb', to: 'rl', via: ['a2'] },
        { from: 'rl', to: 'app', via: ['a3'] },
        { from: 'app', to: 'db', ops: ['buy_ticket', 'view_event'], via: ['a4'] },
      ],
      why: 'Turn away whatever is over 800 a second at the edge so the database never queues.',
    },
  }),
  mk('burst-you-cannot-absorb-messy', BRS, 'messy', {
    clear: true,
    ops: [
      { k: 'text', key: 'title', at: [140, 60], text: 'On-sale burst (4x for 10s)' },
      { k: 'rect', key: 'client', at: [60, 360, 140, 80], label: 'fans' },
      { k: 'rect', key: 'lb', at: [270, 360, 110, 80], label: 'lb' },
      { k: 'rect', key: 'app', at: [460, 360, 140, 80], label: 'app' },
      { k: 'rect', key: 'q', at: [720, 600, 150, 80], label: 'orders q' },
      { k: 'rect', key: 'w', at: [1010, 600, 150, 80], label: 'writer' },
      { k: 'dup', key: 'w2', of: 'w' },
      { k: 'rect', key: 'db', at: [1010, 200, 150, 80], label: 'db' },
      { k: 'arrow', key: 'a1', from: 'client', to: 'lb' },
      { k: 'arrow', key: 'a2', from: 'lb', to: 'app' },
      { k: 'arrow', key: 'ret', from: 'app', to: 'lb', offset: [0, 28], label: '202' },
      { k: 'arrow', key: 'a3', from: 'app', to: 'db', label: 'event page' },
      { k: 'arrow', key: 'a4', from: 'app', to: 'q', label: 'buy (async)' },
      { k: 'line', key: 'a5', from: 'q', to: 'w' },
      { k: 'arrow', key: 'a6', from: 'w', to: 'db', short: 22 },
      { k: 'text', key: 'note', at: [60, 860], text: '400 rps normal, 7 in 10 are orders\nworkers drain after the burst' },
      // The frame goes on last, around what is already drawn, as people tidy up.
      { k: 'frame', key: 'frame', at: [660, 100, 660, 760] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: 'fans' },
        { key: 'lb', type: 'load_balancer', label: 'lb' },
        { key: 'app', type: 'app_server', label: 'app' },
        { key: 'q', type: 'queue', label: 'orders q' },
        { key: 'w', type: 'worker', label: 'writer', params: { instances: 2 }, copies: ['w2'] },
        { key: 'db', type: 'database', label: 'db' },
      ],
      edges: [
        ...chain,
        { from: 'app', to: 'db', ops: ['view_event'], via: ['a3'] },
        { from: 'app', to: 'q', ops: ['buy_ticket'], via: ['a4'] },
        { from: 'q', to: 'w', via: ['a5'] },
        { from: 'w', to: 'db', via: ['a6'] },
      ],
      ignore: ['title', 'note', 'frame', 'ret'],
      why: 'Queue and writers in shorthand: two stacked writer boxes, a line from the queue, an arrow short of the db, a 202 reply arrow.',
    },
  }),
  mk('burst-you-cannot-absorb-tempting', BRS, 'tempting', {
    start: { client: "Fans' browsers", lb: 'Load balancer', app: 'App servers', db: 'Orders database' },
    startEdges: { a1: 'e_client_lb', a2: 'e_lb_app', a3: 'e_app_db' },
    ops: [
      ...place({ client: [160, 400], lb: [440, 400], app: [720, 400], db: [1080, 560] }),
      { k: 'kit', key: 'cache', type: 'cache', at: [1080, 200], label: 'Big cache', params: { Instances: 2, 'Hit rate': 0.95 } },
      { k: 'labelArrow', key: 'a3', label: 'buy' },
      { k: 'arrow', key: 'a4', from: 'app', to: 'cache', label: 'view event' },
      { k: 'arrow', key: 'a5', from: 'app', to: 'db', label: 'miss', offset: [0, -40] },
    ],
    intent: {
      nodes: [
        { key: 'client', type: 'client', label: "Fans' browsers" },
        { key: 'lb', type: 'load_balancer', label: 'Load balancer', params: { instances: 2 } },
        { key: 'app', type: 'app_server', label: 'App servers', params: { instances: 4, concurrency: 8, serviceMs: 4 } },
        { key: 'cache', type: 'cache', label: 'Big cache', params: { instances: 2, hitRate: 0.95 } },
        { key: 'db', type: 'database', label: 'Orders database', params: { concurrency: 2, serviceMs: 2 } },
      ],
      edges: [
        ...chain,
        { from: 'app', to: 'cache', ops: ['view_event'], via: ['a4'] },
        { from: 'app', to: 'db', ops: ['view_event'], missOf: 'cache', via: ['a5'] },
        { from: 'app', to: 'db', ops: ['buy_ticket'], via: ['a3'] },
      ],
      why: 'A big cache for event reads: the orders still hit the database at four times the rate, so it should fail the burst.',
    },
  }),
];
