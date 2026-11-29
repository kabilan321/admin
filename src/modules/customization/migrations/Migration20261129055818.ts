import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261129055818 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "customization_request" ("id" text not null, "status" text check ("status" in ('pending', 'accepted', 'cancelled')) not null default 'pending', "garment" text check ("garment" in ('shirt', 'kurta')) not null, "material" text not null, "material_other" text null, "collar" text not null, "sleeve" text not null, "size" text not null, "measurements" jsonb not null, "notes" text null, "photo_url" text null, "name" text not null, "email" text not null, "phone" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "customization_request_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_customization_request_deleted_at" ON "customization_request" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "customization_request" cascade;`);
  }

}
