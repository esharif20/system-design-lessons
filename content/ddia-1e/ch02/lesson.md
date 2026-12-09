# DDIA 1e, chapter 2: Data Models and Query Languages

Lesson script for review. Each step has a **Scene** (what the diagram shows, with the scene id lane j builds in
`scenes/`), **Text** (2 to 4 short sentences), a **Key idea**, the **Book example** retold in our words, and a
**Ref**. Terms in bold are the entries in `terms.json`. Facts and numbers come from the book; the wording is ours.
Product versions and "today" mean the book's 2017 text, not now.

---

## Section 1: Models stacked on models

### Step 1.1: Four layers, each hiding the next

**Scene.** `layers` (S1). Four floors stacked top to bottom: the app's objects, a general-purpose model (JSON, tables or a graph), bytes, and signals in hardware. Above them sits the real world being modelled. A person token drops through, changing shape at each floor.

**Text.** An app models the world as objects. To store them, it maps those objects onto a general-purpose **data model**. The database maps that model onto bytes, and hardware maps bytes onto physics. Each floor only has to understand the floor directly beneath it.

**Key idea.** Each layer hides the one below behind a cleaner model, so different teams can work at different layers.

**Book example.** The book counts four layers: the developer's objects and APIs; a general model such as JSON or XML documents, relational tables or a graph; the database engineers' encoding of that model as bytes in memory, on disk or on the wire; and hardware turning bytes into currents, light pulses or magnetic fields. How the engine lays out the bytes decides which kinds of query and processing it can support. Big systems add more layers, such as APIs on top of APIs, but the idea is unchanged. This chapter is about the second layer. How engines store it is chapter 3.

**Ref.** DDIA 1e, ch. 2, Data Models and Query Languages.

### Step 1.2: Every model assumes how it will be used

**Scene.** `layers` (S1), second pass. The same person token lands three times on the model floor: as a document, as rows in tables and as a small graph. Each shape gets a tick for some questions and a cross for others.

**Text.** No model is neutral. Each one makes some tasks easy and fast and others clumsy or slow. Because the model shapes what the software above it can do, choosing it is one of the biggest design decisions.

**Key idea.** Pick the data model to suit the application, because it decides which operations come easily.

**Book example.** The chapter opens with Wittgenstein: the limits of your language are the limits of your world. The quote comes from Wittgenstein's Tractatus Logico-Philosophicus (1922). Applied here, the model you store in limits what you can comfortably express. Learning even one model well takes real effort: there are whole shelves of books on relational modelling alone. The chapter compares the relational, document and graph models, and the query languages that go with them.

**Ref.** DDIA 1e, ch. 2, Data Models and Query Languages.

---

## Section 2: Relational model versus document model

### Step 2.1: The relational model and its long reign

**Scene.** `history` (S4), opening. A timeline from 1970 to the 2010s. Tables appear in 1970 and grow into the main lane. Challenger lanes (network and hierarchical, object, XML) rise beside it and fade out one after another.

**Text.** Edgar Codd proposed the **relational model** in 1970: data as relations (tables) holding unordered tuples (rows). Sceptics at first thought no one could build it to run fast. Yet by the mid-1980s it ruled structured data, and when the book was written it had led for 25 to 30 years.

**Key idea.** The relational model hid storage details behind a clean interface, and it generalised far beyond its first use.

**Book example.** It grew out of 1960s and 1970s mainframe business processing: transactions such as sales, banking, airline bookings and warehouse stock, and batch jobs such as invoices, payroll and reports. Rival databases made developers think about how data sat inside the database; the relational model's aim was to hide that. Challengers came and went: network and hierarchical models in the 1970s and early 1980s, object databases from the late 1980s into the early 1990s, XML databases from the early 2000s (only niche use). Each was hyped and none lasted. Meanwhile relational databases spread to publishing, discussion sites, social networks, online shops, games and SaaS tools.

**Ref.** DDIA 1e, ch. 2, Relational Model Versus Document Model.

### Step 2.2: The birth of NoSQL

**Scene.** A hashtag bubble, #NoSQL, pops up in 2009 and spreads into a crowd of database logos. Four labelled arrows push it: scale, open source, special queries, schema frustration.

**Text.** By the 2010s, relational databases faced a new rival movement. **NoSQL** started life in 2009 as a Twitter hashtag for a meetup. The meetup was about open-source, distributed databases that were not relational. It names no particular technology, and people later reread it as "Not Only SQL". Different needs suit different stores, so the book expects relational and non-relational databases to keep being used side by side.

**Key idea.** NoSQL is a movement with several motives, not one technology, and **polyglot persistence** is the likely outcome.

**Book example.** The book lists four forces behind NoSQL: scale beyond what relational databases manage easily (huge datasets or heavy write throughput); a preference for free, open-source software over commercial products; query patterns the relational model handles badly; and frustration with rigid schemas, wanting a more dynamic and expressive model. Using several kinds of store, each picked for its job, is what polyglot persistence means.

**Ref.** DDIA 1e, ch. 2, The Birth of NoSQL.

### Step 2.3: Objects in code, tables in the database

**Scene.** `resume` (S2). A profile card (photo, name, jobs, schools, links) on the left. It shreds into tables on the right: users, positions, education and contact_info joined by user_id, plus regions and industries lookups.

**Text.** When the book was written, most application code was object-oriented, but SQL stores tables, rows and columns, so a translation layer sits between them. That gap is the **impedance mismatch**. ORM frameworks cut the boilerplate, but they cannot make the two models the same.

**Key idea.** Object code and relational tables do not line up, and some translation is always needed.

**Book example.** The book's example is a résumé, Bill Gates's LinkedIn profile. A unique user_id identifies it, and first_name and last_name appear once, so they are plain columns. Jobs, schooling and contact details can repeat, so each is a **one-to-many relationship**. SQL offers three ways to hold them. Separate tables with a foreign key back to users was the usual normalised design before SQL:1999. Later SQL standards added structured and XML types that can be queried and indexed inside a row (to varying degrees in Oracle, DB2, SQL Server and PostgreSQL), and DB2, MySQL and PostgreSQL also offer a JSON type. The third way stores the list as JSON or XML text that only the application understands, so the database usually cannot look inside it. ActiveRecord and Hibernate are the named ORMs. The term "impedance mismatch" comes from electronics, where mismatched circuits reflect signal (a footnote).

**Ref.** DDIA 1e, ch. 2, The Object-Relational Mismatch.

### Step 2.4: The same résumé as one document

**Scene.** `resume` (S2). The tables fold back into a single JSON document. A read arrow fetches it in one hop, against several lookups (or one big join) on the table side. The nested fields redraw as a tree.

**Text.** A résumé is mostly self-contained, so one JSON document suits it well. Everything sits together, so one query fetches the whole profile. The nesting makes the one-to-many tree visible. The book returns to the claimed advantage of having no schema later in the chapter.

**Key idea.** For self-contained, tree-shaped data, the **document model** gives better locality: one read instead of many.

**Book example.** The JSON version has user_id 251, the names, a summary, region_id "us:91", industry_id 131, a photo URL, two positions (co-chair of the Gates Foundation; co-founder and chairman of Microsoft), two schools (Harvard 1973 to 1975, and Lakeside School in Seattle) and contact links to a blog and Twitter. MongoDB, RethinkDB, CouchDB and Espresso are document databases, and JSON is much simpler than XML. Fetching the table version takes either one query per table or a messy join across them all. Some developers feel JSON narrows the impedance mismatch, though the book flags problems with JSON as an encoding for chapter 4.

**Ref.** DDIA 1e, ch. 2, The Object-Relational Mismatch.

### Step 2.5: IDs or text?

**Scene.** `normalise` (S3). Many résumé cards point at one box, region_id → "Greater Seattle Area". A rename event fires: with IDs only that one box changes; with copied text, every card's copy has to change, and a few stay stale.

**Text.** The résumé stores region_id and industry_id, not the words "Greater Seattle Area" and "Philanthropy". The words then live in one place and everything else points at them. Because people never read the ID, nothing ever forces it to change. Removing duplicates like this is **normalisation**.

**Key idea.** Store human-meaningful text once and refer to it by ID, so a change is one write, not many.

**Book example.** Picking from a standard list rather than typing free text gives consistent spelling, no confusion between cities that share a name, a single place to rename (say, after a political change), translation into the reader's language, and better search: a search for philanthropists in Washington state can find this profile because the region list knows Seattle is in Washington. Copies of human text must all be updated when it changes, which costs writes and risks copies that disagree. A footnote adds that the formal normal forms matter little in practice: if a value that could live in one place is repeated, the schema is not normalised. The book sets the normalisation debate aside until Part III.

**Ref.** DDIA 1e, ch. 2, Many-to-One and Many-to-Many Relationships.

### Step 2.6: Many-to-one relationships need joins

**Scene.** `normalise` (S3). Many profiles point at one region and one industry. On the relational side, a **join** arrow resolves them inside the database. On the document side, the app makes a second query, or reads a small cached list held in its own memory.

**Text.** Normalising creates a **many-to-one relationship**: many people live in one region. Relational databases resolve these with joins as a matter of course. When the book was written, many document stores joined badly or not at all. The application then had to join with extra queries.

**Key idea.** Without joins in the database, the join work moves into application code.

**Book example.** A region or industry list is probably small and slow to change, so an app might keep it in memory. Even so, the joining has moved out of the database and into the app. A footnote gives the picture when the book was written: RethinkDB supported joins, MongoDB did not, and CouchDB allowed them only in predeclared views.

**Ref.** DDIA 1e, ch. 2, Many-to-One and Many-to-Many Relationships.

### Step 2.7: Data grows more connected

**Scene.** `normalise` (S3). Dotted rectangles mark the parts that could each be one document. New features arrive: a company becomes its own page with a logo, and a recommendation links one user to another. Arrows start crossing between the rectangles.

**Text.** A first version may fit neatly into separate documents. Then features arrive that link things together. Each new link is a reference across documents, and references need joins.

**Key idea.** Data tends to become more interconnected as an app grows, so plan for **many-to-many** relationships.

**Book example.** The book extends the résumé in two ways. First, organisations and schools become entities rather than strings, each with its own page, logo and news feed, and résumés link to them; a LinkedIn screenshot shows a company name as a link, not plain text (Figure 2-3). Second, users can recommend each other, and a recommendation shows the recommender's name and photo; if they change their photo, it must change on every recommendation, so the recommendation must reference their profile. Figure 2-4 marks the parts that could each be one document. Links to companies, schools and other people reach outside each document, so they need joins.

**Ref.** DDIA 1e, ch. 2, Many-to-One and Many-to-Many Relationships.

---

## Section 3: Are document databases repeating history?

### Step 3.1: IMS, the tree of 1968

**Scene.** `history` (S4). A timeline lane for 1968: an IMS record tree, each record with exactly one parent. It looks just like the JSON tree from step 2.4.

**Text.** The **hierarchical model** of IBM's IMS stored every record inside one parent, as a tree. Like document databases, it handled one-to-many well, made many-to-many hard and had no joins. Developers either duplicated data or resolved references by hand.

**Key idea.** Document databases face the same many-to-many problem as the 1960s and 1970s.

**Book example.** IBM first sold IMS (Information Management System) in 1968. It began as an inventory system for the Apollo space programme. It was the most popular business database of the 1970s and, as of the book's 2017 text, still ran on IBM mainframes. Its trees of nested records strongly resemble JSON. The two leading fixes for its limits were the relational model and the network model. Their argument, the "great debate", ran through most of the 1970s, and the relational model won.

**Ref.** DDIA 1e, ch. 2, Are Document Databases Repeating History?

### Step 3.2: CODASYL and access paths

**Scene.** `history` (S4). The network-model lane: records with several parents, joined by pointer links. A cursor hops from a root along one chain to reach a record. Then a new feature needs data that no existing path reaches. Adding a path means rewriting the handwritten query code.

**Text.** The **network model** let a record have several parents, so many-to-one and many-to-many could be stored. But links were stored pointers, and the only way to reach a record was to walk an **access path** from a root. Programmers had to hold every path in their heads.

**Key idea.** Hand-chosen access paths are fast on old hardware, but they make queries and schema changes brittle.

**Book example.** A committee, the Conference on Data Systems Languages (CODASYL), standardised the network model, and several vendors built it. In the book's example, one "Greater Seattle Area" record is linked from every user living there. The simplest access path is like walking a linked list. Queries moved a cursor through record lists, and committee members likened it to steering through an n-dimensional space. Choosing paths by hand made good use of 1970s tape drives, whose seeks were very slow. The cost was complex, rigid code: with no path to the data you wanted, you had to rewrite handwritten query code, so the data model was hard to change.

**Ref.** DDIA 1e, ch. 2, Are Document Databases Repeating History?

### Step 3.3: The relational model puts data in the open

**Scene.** `history` (S4). The relational lane: plain tables, and a **query optimiser** box that draws the route to the data. A new index is added and only the optimiser's route moves. The query text stays the same.

**Text.** A relational table is just a set of rows. You can read any rows matching any condition, look one up by key, or insert anywhere, with no nested structure or paths to follow. The optimiser picks the access path automatically, so new indexes speed up old queries without changing them.

**Key idea.** One optimiser, written once, serves every application on the database. Over time, that general approach outperforms access paths coded by hand.

**Book example.** The optimiser settles the order in which a query's parts run and the indexes it uses. That is the old access path, but chosen by the database, not the developer. Optimisers took years of research to build, yet once built they serve every app. A footnote adds that foreign-key constraints are optional in the relational model, and that relational joins happen when you query, whereas in CODASYL the join was effectively made when you inserted.

**Ref.** DDIA 1e, ch. 2, Are Document Databases Repeating History?

### Step 3.4: Where documents stand

**Scene.** `history` (S4), last frame. The document lane slides back next to IMS for nested data. For references it lines up with the relational lane: both store an ID and resolve it when reading.

**Text.** Document databases went back to the hierarchy in one way: nested one-to-many data lives inside its parent. For many-to-one and many-to-many, though, they work like relational databases. The related item is named by a unique ID and looked up at read time.

**Key idea.** For references, a foreign key and a document reference are the same idea, resolved by a join or a follow-up query.

**Book example.** The relational model calls the identifier a foreign key, and the document model calls it a document reference. Either way it is resolved when data is read. As of the book's 2017 text, document databases had not gone down CODASYL's road of stored pointer paths.

**Ref.** DDIA 1e, ch. 2, Are Document Databases Repeating History?

---

## Section 4: Relational versus document databases today

### Step 4.1: Which gives simpler code?

**Scene.** `resume` (S2), compare view. Left: a document loaded whole in one fetch. Right: the same data **shredded** into tables. Then a many-to-many feature arrives, and the document side sprouts app-side join code.

**Text.** If data is a tree loaded all at once, documents keep code simple, and **shredding** it into tables adds clumsy schemas. If the app needs many-to-many links, documents lose their appeal: you either denormalise and keep the copies consistent yourself, or join in the app, which is usually slower. Neither model wins in general.

**Key idea.** The relationships in your data decide which model gives simpler code.

**Book example.** The book keeps to data-model differences here and leaves fault tolerance and concurrency for chapters 5 and 7. Documents offer schema flexibility, locality and a closer fit to app objects; relational answers with stronger joins and better handling of many-to-one and many-to-many links. One document limitation: you cannot point straight at a nested item, only say something like "the second position of user 251", much like an access path, which is fine while nesting stays shallow. An analytics app that logs which events happened when may never need many-to-many. For highly interconnected data, documents are awkward, relational is acceptable, and graphs are the most natural.

**Ref.** DDIA 1e, ch. 2, Relational Versus Document Databases Today.

### Step 4.2: Schema-on-read versus schema-on-write

**Scene.** `schema` (S5). Two record stacks. On the write side a gate checks each record against the schema as it is stored. On the read side records go in as they are, and a reader function makes sense of each shape when it is read.

**Text.** Calling document databases "schemaless" misleads, because the code reading the data still expects a structure. The real difference is when the structure applies. **Schema-on-read** leaves it implicit and interprets data when it is read. Schema-on-write makes it explicit and checks every write.

**Key idea.** Reading code usually assumes a schema anyway. The choice is whether the database enforces it on write or your code assumes it on read.

**Book example.** Most document databases, and JSON support in relational databases, enforce no schema; XML support often allows optional validation. Without a schema, any keys and values can be added, and readers get no guarantee about which fields exist. The book compares schema-on-read to dynamic (runtime) type checking and schema-on-write to static (compile-time) checking. Like that argument, there is no single right answer.

**Ref.** DDIA 1e, ch. 2, Relational Versus Document Databases Today.

### Step 4.3: Splitting one name field into two

**Scene.** `schema` (S5). A change: full name becomes first_name plus last_name. The document side writes the new shape and patches old records when they are read. The relational side runs ALTER (a quick flash) and then UPDATE (a slow sweep over every row). A slider sets how many old rows are left.

**Text.** With documents you start writing the new fields and add read-time code for old records. With a relational schema you add the column and backfill it. ALTER TABLE is usually fast. Rewriting every row is slow on any database, so you can leave the new column empty and fill it on read, just as documents do.

**Key idea.** Schema changes need not mean downtime; backfilling every row is the slow part on any database.

**Book example.** The document fix is a small check: if a user has a name but no first_name, take the first word (with a comment saying documents written before 8 December 2013 lack the field). The relational fix is ALTER TABLE users ADD COLUMN first_name, then an UPDATE using split_part in PostgreSQL or substring_index in MySQL. Most relational systems run the ALTER in milliseconds. MySQL was the notable exception: it copied the whole table, which could mean minutes or hours of downtime on a big table, though tools exist to work around it.

**Ref.** DDIA 1e, ch. 2, Relational Versus Document Databases Today.

### Step 4.4: When schema-on-read wins

**Scene.** `schema` (S5). A stream of records in many shapes, some from a partner system outside your control, flows past the write gate, which would have to reject most of them. On the read side each shape is handled as it comes.

**Text.** Schema-on-read helps when records really do differ in shape. When every record should look the same, a schema records that shape and makes the database hold to it.

**Key idea.** Use schema-on-read for heterogeneous data, and an explicit schema when records share one shape.

**Book example.** The book gives two cases where a schema hurts more than it helps: too many kinds of object to give each its own table, and structure set by external systems you do not control and that may change at any moment. Schema evolution gets fuller treatment in chapter 4.

**Ref.** DDIA 1e, ch. 2, Relational Versus Document Databases Today.

### Step 4.5: Locality cuts both ways

**Scene.** `resume` (S2). A page render fetches the whole document in one read, against several index lookups and disk seeks for the tables. Then a one-field update rewrites the entire document, and a growing document has to move.

**Text.** A document is stored as one continuous encoded string, so rendering a whole profile is one fetch. That **data locality** only pays when you need most of the document. The database usually reads all of it, even for one field, and updates usually rewrite all of it.

**Key idea.** Keep documents small and avoid writes that grow them; locality helps only whole-document reads.

**Book example.** Documents are stored as JSON, XML or a binary form such as MongoDB's BSON. Only updates that keep the encoded size the same are easy to do in place. These limits, the book says, sharply narrow where document databases are useful. Locality is not unique to documents: Google's Spanner lets a schema nest child rows inside a parent table, Oracle has multi-table index cluster tables, and Bigtable's column families (used in Cassandra and HBase) exist to manage locality too.

**Ref.** DDIA 1e, ch. 2, Relational Versus Document Databases Today.

### Step 4.6: The two models are converging

**Scene.** Two lanes, relational and document, drift together. JSON and XML columns appear on the relational side, and joins on the document side, until they overlap in a hybrid band.

**Text.** Relational databases gained XML and then JSON support, with indexing and querying inside documents. Some document databases gained joins. A database that handles document-like data and relational queries lets each app use the mix it needs.

**Key idea.** Mixing relational and document features is a good direction for databases.

**Book example.** As of the book's 2017 text: most relational databases except MySQL had XML support since the mid-2000s; PostgreSQL 9.3, MySQL 5.7 and IBM DB2 10.5 added comparable JSON support; RethinkDB has relational-style joins; and some MongoDB drivers resolve references automatically, which is really a client-side join, probably slower because of extra round trips. A footnote points out that Codd's original paper already allowed "nonsimple domains", nested relations inside a row, more than 30 years before SQL gained JSON and XML support.

**Ref.** DDIA 1e, ch. 2, Relational Versus Document Databases Today.

---

## Section 5: Query languages

### Step 5.1: Say what you want, not how

**Scene.** `declarative` (S6). Left: an imperative loop walks the animals list one item at a time, pushing sharks into a result. Right: one line of SQL, and an optimiser box chooses how to run it.

**Text.** **Imperative** code tells the computer which steps to take, in order. A **declarative query language** such as SQL states the pattern of results you want, and how to sort, group or aggregate them. The database decides how to find them: which indexes, which join methods, which order.

**Key idea.** Declarative queries describe the result and leave the method to the optimiser.

**Book example.** The book shows "find the sharks" three ways: a JavaScript function that loops over animals and pushes each one whose family is Sharks; relational algebra, where the selection operator sigma picks animals with family = Sharks; and SQL, SELECT * FROM animals WHERE family = 'Sharks', which closely follows the algebra. IMS and CODASYL used imperative APIs; a footnote adds that apps typically iterated over records in COBOL, one at a time.

**Ref.** DDIA 1e, ch. 2, Query Languages for Data.

### Step 5.2: Why declarative wins

**Scene.** `declarative` (S6). The database quietly moves rows around to reclaim space. The SQL query still returns the right sharks. The loop, which may have relied on the old order, gets a cross. Then the work splits across several cores. The declarative query splits easily; the loop, with its fixed order of steps, resists splitting.

**Text.** Declarative queries are shorter and easier to work with. The bigger gain is that the engine stays hidden, so its makers can speed it up while old queries keep working. Because SQL promises no order, the database can reorganise data freely.

**Key idea.** Declarative languages leave room to optimise and to run in parallel.

**Book example.** A database reclaiming disk space may move records and change their order. SQL never promised an order, so nothing breaks. With imperative code the database cannot know whether the code depends on the order, so it cannot move the data safely. SQL's narrower power is exactly what gives the engine its freedom. When the book was written, CPUs gained speed by adding cores rather than by raising clock speed. Imperative code fixes an order of steps and is hard to spread over cores or machines, while a declarative query states only the result, so the database may run it in parallel.

**Ref.** DDIA 1e, ch. 2, Query Languages for Data.

### Step 5.3: Declarative styling in the browser

**Scene.** `declarative` (S6), web panel. An ocean-animals page whose navigation has Sharks marked selected. The CSS rule matches its title in one sweep. The DOM loop walks the tree node by node. Then the user clicks Whales: CSS moves the blue highlight, but the loop leaves Sharks blue.

**Text.** The same contrast shows up in a browser. One CSS rule says "a p directly inside an li with class selected gets a blue background". The imperative version in JavaScript is long, hard to read and buggy.

**Key idea.** Declarative patterns stay correct as things change and get faster for free; imperative code does neither.

**Book example.** The page about ocean animals lists Sharks (great white, tiger, hammerhead) and Whales (blue, humpback, fin), with Sharks marked selected. CSS uses the selector li.selected > p; XSL uses the XPath li[@class='selected']/p; both are declarative. The DOM version loops over every li, checks its class, loops over its children, checks each is a p element and sets a style attribute. It has two serious problems. If the selected class moves, the blue stays until the page reloads, whereas the browser drops a CSS rule's effect by itself. And faster APIs such as getElementsByClassName or document.evaluate mean rewriting the code, while browser makers can speed up CSS and XPath without breaking pages. The book draws the same lesson for databases.

**Ref.** DDIA 1e, ch. 2, Declarative Queries on the Web.

### Step 5.4: MapReduce, between the two

**Scene.** `declarative` (S6), MapReduce panel. Two December 1995 shark sightings (3 animals and 4) each emit a "1995-12" key. The framework groups them by key, and reduce adds [3, 4] to give 7.

**Text.** **MapReduce** crunches very large datasets in bulk, spread over many machines. You supply two pure functions, map and reduce, and the framework calls them repeatedly. It is neither fully declarative nor fully imperative.

**Key idea.** Purity lets the framework place, reorder and retry map and reduce calls freely, including after a crash.

**Book example.** Google popularised MapReduce; MongoDB and CouchDB offered a limited form for read-only queries across many documents, and chapter 10 covers it fully. Map and reduce are borrowed from functional programming, where they are also called collect and fold or inject. A marine biologist logs every sighting and wants sharks counted per month. In PostgreSQL that is a GROUP BY over date_trunc('month', ...), which rounds a timestamp down to the start of its month, summing num_animals for the Sharks family. In MongoDB, a declarative filter (a MongoDB extension to MapReduce) picks shark documents, map emits a year-month key with each sighting's count, the framework groups by key, reduce sums each group, and the output goes to a collection called monthlySharkReport. Pure means using only the inputs: no extra database queries and no side effects. Even so, they can do real work, such as string parsing and calculations.

**Ref.** DDIA 1e, ch. 2, MapReduce Querying.

### Step 5.5: NoSQL reinvents SQL

**Scene.** `declarative` (S6). The same shark count is redrawn as a two-stage **aggregation pipeline**, $match and then $group, beside the SQL GROUP BY. The two stages line up with SQL's WHERE and GROUP BY.

**Text.** Writing two carefully matched functions is harder than writing one query, and it gives the optimiser less to work with. So MongoDB added a declarative language, the aggregation pipeline, for the same job.

**Key idea.** A NoSQL system can end up reinventing SQL in disguise.

**Book example.** MapReduce is a low-level model for running work across a cluster. SQL can be compiled into a pipeline of MapReduce jobs (chapter 10), but many distributed SQL engines do not use MapReduce at all, and nothing ties SQL to one machine. Running JavaScript inside a query is not unique to MapReduce either: some SQL databases accept JavaScript functions. MongoDB 2.2 added the aggregation pipeline. The shark query becomes a $match on family followed by a $group by $year and $month with a $sum of animals. Its power is roughly a subset of SQL's, written as JSON instead of English-like sentences, which the book calls a matter of taste.

**Ref.** DDIA 1e, ch. 2, MapReduce Querying.

---

## Section 6: Graph-like data models

### Step 6.1: When everything connects to everything

**Scene.** `graph` (S7). Points and lines: a social graph, a web of linked pages and a road map. Then one graph mixes kinds of thing (people, places, events, comments), with edges of different kinds between them.

**Text.** Documents suit trees and records with few links. Tables handle a few many-to-many links well enough. Once links dominate the data, a graph is the more natural fit. A graph has **vertices** (things) and **edges** (relationships between them).

**Key idea.** The more connected your data, the more a graph fits.

**Book example.** Vertices are also called nodes or entities; edges are relationships or arcs. Examples: social graphs of who knows whom, the web graph of pages and links, and road or rail networks of junctions and lines. Known algorithms run on them: shortest path for car navigation, and PageRank for ranking web pages by popularity. A graph need not hold one kind of thing: In the book's account, Facebook keeps a single graph whose vertices are people, places, events, check-ins and comments, with edges for friendships, where a check-in happened, who commented on what and who attended which event.

**Ref.** DDIA 1e, ch. 2, Graph-Like Data Models.

### Step 6.2: Lucy and Alain

**Scene.** `graph` (S7). The chapter's example graph, Figure 2-5: Lucy (born in Idaho), Alain (born in Beaune, France), married to each other and living in London. Location vertices nest upwards through WITHIN edges, for example Idaho within the United States within North America.

**Text.** The graph sections share one small example graph. It shows two people, Lucy, who comes from Idaho, and Alain, who comes from Beaune in France. They are married and live in London.

**Key idea.** One example graph serves every graph model and language that follows, so they can be compared like for like.

**Book example.** The graph could come from a social network or a family-history database. The book covers two kinds of graph model: the **property graph** and the **triple-store**. When it was written, Neo4j, Titan and InfiniteGraph implemented the first, and Datomic and AllegroGraph the second. It covers three declarative graph languages: Cypher, SPARQL and Datalog. Imperative options exist too, such as the Gremlin query language and graph-processing frameworks like Pregel (chapter 10).

**Ref.** DDIA 1e, ch. 2, Graph-Like Data Models.

### Step 6.3: Property graphs

**Scene.** `graph-in-sql` (S8). One vertex expands into its parts: an ID, outgoing edges, incoming edges and properties. One edge expands into ID, tail, head, label and properties. Then both collapse into two tables, vertices and edges, with an index on each end of the edges.

**Text.** In a property graph, each vertex has an ID, its outgoing and incoming edges, and a set of key-value properties. Each edge has an ID, a tail vertex (where it starts), a head vertex (where it ends), a label and its own properties. You can picture the whole store as two relational tables.

**Key idea.** Any vertex may link to any other, and you can follow edges both ways.

**Book example.** The book's two-table schema stores vertices as vertex_id with a PostgreSQL json properties column. Edges hold edge_id, tail_vertex and head_vertex (both referencing vertices), a label and json properties. It indexes both tail_vertex and head_vertex. Three things follow: no schema limits which kinds of vertex may be linked; with indexes on both ends you can walk a path forwards or backwards; and different labels let one graph hold many kinds of fact while staying tidy.

**Ref.** DDIA 1e, ch. 2, Property Graphs.

### Step 6.4: What graphs express easily

**Scene.** `graph` (S7). The example graph highlights its quirks: French départements and régions beside US states (the text adds counties), a country inside a country, and Lucy's home given as a city but her birthplace only as a state. Then allergen vertices are added, linked to people and foods.

**Text.** A graph copes with structure that differs from place to place, and with facts known at different levels of detail. Adding a new kind of fact means adding vertices and edges, not reshaping tables. That makes graphs good for evolving apps.

**Key idea.** Graphs handle irregular structure and extend easily as features arrive.

**Book example.** The book points to three things a traditional relational schema finds hard here. Countries divide differently: France into départements and régions, the US into counties and states. History has quirks such as a country within a country. And detail varies: Lucy's home is a city, her birthplace only a state. It then imagines recording food allergies: a vertex per allergen, edges from people to their allergens, and links from allergens to the foods that contain them. A query can then find what each person can safely eat.

**Ref.** DDIA 1e, ch. 2, Property Graphs.

### Step 6.5: Cypher

**Scene.** `graph` (S7). A MATCH pattern lights up: from a person, a BORN_IN edge, then WITHIN edges repeated upwards to the United States; and a LIVES_IN edge, then WITHIN edges up to Europe. Lucy matches. A toggle switches between two query plans.

**Text.** **Cypher** is Neo4j's declarative language for property graphs. You draw the pattern with arrows: (Idaho) -[:WITHIN]-> (USA) makes or matches an edge. WITHIN*0.. means "follow WITHIN zero or more times", like * in a regular expression. The question here: who was born in the US and now lives in Europe?

**Key idea.** In Cypher you state the path pattern, and the engine chooses how to search for it.

**Book example.** Cypher is named after a character in The Matrix and has nothing to do with cryptography. The book's CREATE statement adds North America, the United States and Idaho as locations, with type properties continent, country and state, plus Lucy as a person, then links Idaho WITHIN USA WITHIN North America and Lucy BORN_IN Idaho. The emigrants query matches people with a BORN_IN path to the United States and a LIVES_IN path to Europe, and returns their names. The engine could scan every person and check both paths. Or, with an index on name, it could start at the US and Europe vertices, walk incoming WITHIN edges down to every place inside them, then follow incoming BORN_IN and LIVES_IN edges to people. The query does not change either way.

**Ref.** DDIA 1e, ch. 2, The Cypher Query Language.

### Step 6.6: The same question in SQL

**Scene.** `graph-in-sql` (S8). The two tables again. Each recursive step adds one more layer of joins, and a line counter climbs: 4 lines of Cypher against 29 of SQL. A street level is added to the hierarchy: the recursive query copes, and a query with a fixed number of joins does not.

**Text.** You can store a graph in tables, but querying it is harder. You don't know in advance how many WITHIN hops lie between a place and its country, so the number of joins isn't fixed. SQL handles this with a **recursive common table expression**, but it is clumsy.

**Key idea.** Use a model that suits the queries: 4 lines in one language can be 29 in another.

**Book example.** A LIVES_IN edge might point at a street, city, district, region or state, each sitting some levels below a country. Since SQL:1999, WITH RECURSIVE expresses paths of varying length; the book lists PostgreSQL, IBM DB2, Oracle and SQL Server as supporting it. The SQL version builds four sets: in_usa (start from the vertex named United States and keep adding places with a within edge into the set), in_europe likewise, born_in_usa (people with a born_in edge into in_usa) and lives_in_europe. A final join keeps the people in both. That is the book's 4 lines against 29.

**Ref.** DDIA 1e, ch. 2, Graph Queries in SQL.

### Step 6.7: Triple-stores and Turtle

**Scene.** `triples-datalog` (S9). Each edge and property of the example graph turns into a three-part statement. Turtle lines then assemble the graph from them.

**Text.** A triple-store holds every fact as subject, predicate, object, as in (Jim, likes, bananas). If the object is a plain value, the triple is a property, such as (lucy, age, 33). If the object is another vertex, the triple is an edge, such as (lucy, marriedTo, alain). It is mostly the property graph in other words.

**Key idea.** Triples express the same graph with one uniform statement shape.

**Book example.** The book writes the example in Turtle, a subset of Notation3 (N3). Vertices appear as _:lucy, _:idaho and so on; these names mean nothing outside the file and only show which triples share a vertex. "a :Person" gives a type, and semicolons let several statements share one subject, which makes Turtle readable. Datomic is a triple-store that makes no claim to belong to the semantic web; a footnote says it technically stores 5-tuples, the two extra fields being versioning metadata.

**Ref.** DDIA 1e, ch. 2, Triple-Stores and SPARQL.

### Step 6.8: RDF and the semantic web

**Scene.** `triples-datalog` (S9). The same triples shown twice, as compact Turtle and as long RDF/XML. A converter arrow joins them. Predicates grow namespace prefixes so that two datasets' "within" never clash.

**Text.** The semantic web aimed to have sites publish machine-readable data alongside human pages, in **RDF**, forming a web of data. The hype peaked in the early 2000s. When the book was written, there was still no sign of it working in practice. Triples still make a good internal data model.

**Key idea.** Judge triples on their own merits, separately from the semantic web's hype.

**Book example.** RDF was meant to let different websites publish in one format so their data could be merged automatically, a "database of everything". The book faults its hubris, its tangle of acronyms and its over-complex standards, yet credits the project with useful work. RDF/XML says the same as Turtle far more verbosely, and tools such as Apache Jena convert between formats. Subjects, predicates and objects are often URIs, so your within and someone else's within never collide when datasets are combined. The namespace need not resolve to anything; the book's examples use the urn:example: prefix, declared once at the top of the file.

**Ref.** DDIA 1e, ch. 2, Triple-Stores and SPARQL.

### Step 6.9: SPARQL

**Scene.** `triples-datalog` (S9). The emigrants question in SPARQL lights up the same paths as Cypher: ?person bornIn, then within*, then the name "United States".

**Text.** **SPARQL**, pronounced "sparkle", queries triple-stores built on the RDF data model. It came before Cypher, and Cypher borrowed its pattern matching, so the two look alike. The emigrants query is even shorter in SPARQL.

**Key idea.** Because RDF uses predicates for both properties and edges, one syntax matches both.

**Book example.** The SPARQL query selects ?personName where ?person has that name, ?person :bornIn / :within* / :name "United States", and ?person :livesIn / :within* / :name "Europe". Variables begin with a question mark. The Cypher path from BORN_IN through WITHIN*0.. becomes :bornIn / :within*. Matching a property, such as a vertex named United States, uses the same syntax as matching an edge. The letters stand for SPARQL Protocol and RDF Query Language. The book rates it a strong tool inside applications, whether or not the semantic web ever arrives.

**Ref.** DDIA 1e, ch. 2, Triple-Stores and SPARQL.

### Step 6.10: Graph databases are not CODASYL again

**Scene.** `triples-datalog` (S9), side panel. Side by side: CODASYL's fixed nesting, ordered child lists and cursor paths, against a graph with free links, direct jumps to any vertex by ID or index, and declarative queries.

**Text.** A graph database can look like the old network model. It differs in four ways that matter: no schema limits what links to what; any vertex can be reached directly; nothing is stored in order; and queries can be declarative.

**Key idea.** Graphs keep CODASYL's many-to-many power and drop its rigidity.

**Book example.** Graph databases keep CODASYL's links but drop its constraints. Queries show the biggest gap. CODASYL offered only imperative code, which was awkward to write and fragile when the schema changed. Graph databases allow imperative traversal too, but most also offer declarative languages such as Cypher and SPARQL. Access differs as well. CODASYL meant walking a path to a record, while a graph vertex can be fetched by its ID or found through an index. Ordering is a third gap. CODASYL kept a record's children in sequence, which shaped storage and made every insert pick a position. Graphs store no order, and queries sort their results. Last, a CODASYL schema fixed which record types could nest inside which, while any graph vertex may link to any other.

**Ref.** DDIA 1e, ch. 2, Triple-Stores and SPARQL.

### Step 6.11: Datalog, the foundation

**Scene.** `triples-datalog` (S9). Datalog facts as predicate(subject, object). Rules fire in rounds: within_recursive climbs from North America to the USA to Idaho (Figure 2-6). Then the migrated rule joins the paths and answers Lucy.

**Text.** **Datalog** is older than SPARQL and Cypher, and later languages build on it. A fact is written predicate(subject, object). Rules define new predicates from facts and from other rules, including themselves, so a complex query is built up one small piece at a time.

**Key idea.** Datalog rules combine and reuse like functions: awkward for one-off queries, strong for complex data.

**Book example.** Academics studied Datalog in the 1980s. Datomic used it, and Cascalog implemented it for querying large datasets in Hadoop. It is a subset of Prolog; a footnote says Datomic and Cascalog write it as Clojure S-expressions, while the book uses Prolog syntax for readability. Facts look like name(usa, 'United States'), within(idaho, usa) and born_in(lucy, idaho). In a rule, words starting with a capital letter are variables. A rule fires when everything right of :- matches, and its left side then counts as a new fact. Rule 1 makes within_recursive(Location, Name) from name, and rule 2 climbs one within edge at a time. Applying them gives within_recursive(namerica, 'North America'), then usa, then idaho. Rule 3, migrated(Name, BornIn, LivingIn), joins birth and home places. The query migrated(Who, 'United States', 'Europe') answers Lucy.

**Ref.** DDIA 1e, ch. 2, The Foundation: Datalog.

---

## Section 7: Putting it together

### Step 7.1: One tree, then tables, then two new directions

**Scene.** `history` (S4), summary frame. The hierarchical lane gives way to relational. Then NoSQL splits two ways: documents (self-contained, few links) and graphs (anything linked to anything).

**Text.** Data began as one big tree, which handled many-to-many badly, so the relational model arrived. Later, some applications fitted the relational model badly too. NoSQL later went two ways: documents for self-contained records, and graphs for data where anything may relate to anything. All three are in wide use, each good in its own domain.

**Key idea.** No single model fits every job. You can emulate one model in another, but the result is usually awkward.

**Book example.** Graph data can live in a relational database, but awkwardly, which is why different systems exist for different purposes. Document and graph stores usually do not enforce a schema, which makes it easier to adapt to changing requirements. But the application still assumes some structure, so the real question is whether the schema is explicit (on write) or implicit (on read).

**Ref.** DDIA 1e, ch. 2, Summary.

### Step 7.2: The chapter's query languages

**Scene.** `layers` (S1), closing frame. The model floor lights up with each query language met in this chapter, grouped by the model it serves.

**Text.** Each data model comes with its own way of querying it. The chapter met SQL; MapReduce and MongoDB's aggregation pipeline; and, for graphs, Cypher, SPARQL and Datalog. CSS and XSL/XPath are not database languages, but they show the same declarative idea.

**Key idea.** Choose the model and its query language together, to suit the job.

**Book example.** The summary groups the languages by model: SQL for relational data, MapReduce and the aggregation pipeline for MongoDB's documents, and three declarative languages for graphs. It mentions CSS and XSL/XPath again for their interesting parallels with database queries.

**Ref.** DDIA 1e, ch. 2, Summary.

### Step 7.3: What the chapter left out

**Scene.** `layers` (S1), last frame. Three more models flicker at the edge of the model floor (genomes, physics data, text search), then the floor dims and hands over to the bytes floor below, which is chapter 3.

**Text.** Many data models go unmentioned in this chapter. The book gives three examples of specialised needs. Chapter 3 then turns to the trade-offs of implementing the models covered here.

**Key idea.** Specialised data can need specialised tools beyond the relational, document and graph models.

**Book example.** Genome researchers run sequence-similarity searches, matching one very long DNA string against a large database of similar strings, which none of these databases handle, hence specialist software such as GenBank. Particle physics has needed analysis at huge scale for a long time. When the book was written, the Large Hadron Collider held hundreds of petabytes, so it needed custom systems to keep hardware affordable. And full-text search is arguably a model of its own, often used beside databases. Search indexes come up briefly in chapter 3 and again in Part III.

**Ref.** DDIA 1e, ch. 2, Summary.

---

## Coverage check

Outline items (T-numbers in the review outline) to steps. Footnotes appear in the Book example of the step named.

| Items | Steps |
| --- | --- |
| T1–T4 | 1.1, 1.2 |
| T5–T9 | 2.1 |
| T10–T12 | 2.2 |
| T13–T15 (footnote i) | 2.3 |
| T16–T19 | 2.4 |
| T20–T22 (footnote ii) | 2.5 |
| T23–T24 (footnote iii) | 2.6 |
| T25–T26 | 2.7 |
| T27–T29 | 3.1 |
| T30–T32 | 3.2 |
| T33–T34 (footnote iv) | 3.3 |
| T35 | 3.4 |
| T36–T40 | 4.1 |
| T41 | 4.2 |
| T42–T43 | 4.3 |
| T44 | 4.4 |
| T45–T47 | 4.5 |
| T48 (footnote v) | 4.6 |
| T49–T50 (footnote vi) | 5.1 |
| T51–T53 | 5.1, 5.2 |
| T54–T55 | 5.3 |
| T56–T59 | 5.4 |
| T60–T61 | 5.5 |
| T62–T64 | 6.1 |
| T65–T66 | 6.2 |
| T67–T69 | 6.3 |
| T70–T71 | 6.4 |
| T72–T74 | 6.5 |
| T75 | 6.6 |
| T76–T77 (footnote vii) | 6.7 |
| T78–T80 | 6.8 |
| T81 | 6.9 |
| T82 | 6.10 |
| T83 (footnote viii) | 6.11 |
| T84–T86 | 7.1 |
| T87 | 7.2 |
| T88–T89 | 7.3 |
