import { getTableName, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * Table-qualified reference ("table"."column") for the OUTER side of a correlated subquery that sits
 * in a select list.
 *
 * Why it exists: when a Drizzle select has no joins, it renders select-list columns without their
 * table name, and that includes columns inside raw `sql` fragments. So in
 *
 *   db.select({ saves: sql`(select count(*) from ${saves} where ${saves.opportunityId} = ${opportunities.id})` })
 *     .from(opportunities)
 *
 * `${opportunities.id}` renders as a bare "id", which Postgres binds to saves.id: wrong counts, silently.
 * Write `${outer(opportunities.id)}` instead. WHERE clauses are not affected.
 */
export const outer = (c: AnyPgColumn) =>
  sql`${sql.identifier(getTableName(c.table))}.${sql.identifier(c.name)}`;
