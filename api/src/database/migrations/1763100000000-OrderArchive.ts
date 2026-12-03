import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Admin “sipariş sil” = arşivle (soft delete). Kayıt silinmez, listeden gizlenir. */
export class OrderArchive1763100000000 implements MigrationInterface {
  name = 'OrderArchive1763100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders"
      ADD COLUMN IF NOT EXISTS "archived_at" timestamptz NULL,
      ADD COLUMN IF NOT EXISTS "archived_by_id" uuid NULL,
      ADD COLUMN IF NOT EXISTS "archive_reason" text NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_orders_archived_at"
      ON "orders" ("archived_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_orders_archived_at"`);
    await queryRunner.query(`
      ALTER TABLE "orders"
      DROP COLUMN IF EXISTS "archive_reason",
      DROP COLUMN IF EXISTS "archived_by_id",
      DROP COLUMN IF EXISTS "archived_at"
    `);
  }
}
