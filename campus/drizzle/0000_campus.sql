CREATE TABLE tickets (
 token TEXT PRIMARY KEY,
 seats TEXT NOT NULL,
 status TEXT NOT NULL,
 expires INTEGER NOT NULL,
 reference TEXT UNIQUE
);
--> statement-breakpoint
CREATE INDEX ticket_deadline ON tickets(expires);
--> statement-breakpoint
CREATE TABLE shelf (
 reader TEXT NOT NULL,
 book TEXT NOT NULL,
 status TEXT NOT NULL,
 expires INTEGER NOT NULL,
 renewed INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(reader, book)
);
--> statement-breakpoint
CREATE INDEX stock ON shelf(book,expires);
