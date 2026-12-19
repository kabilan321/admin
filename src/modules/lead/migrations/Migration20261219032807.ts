import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261219032807 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "lead" drop constraint if exists "lead_reference_unique";`);
    this.addSql(`create table if not exists "chat_session" ("id" text not null, "channel" text check ("channel" in ('web', 'whatsapp')) not null, "external_id" text not null, "flow" text null, "step" text null, "answers" jsonb null, "lead_id" text null, "handed_to_human" boolean not null default false, "last_message_at" timestamptz null, "expires_at" timestamptz null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "chat_session_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_chat_session_deleted_at" ON "chat_session" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_chat_session_channel_external_id" ON "chat_session" ("channel", "external_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "lead" ("id" text not null, "reference" text not null, "type" text check ("type" in ('solar_quote', 'site_survey', 'contact', 'water_test', 'dealer', 'bulk', 'warranty', 'service', 'callback', 'chatbot', 'newsletter')) not null, "division" text check ("division" in ('aqua', 'solar', 'both')) null, "status" text check ("status" in ('new', 'contacted', 'survey_booked', 'quoted', 'won', 'lost', 'spam')) not null default 'new', "score" integer not null default 0, "temperature" text check ("temperature" in ('hot', 'warm', 'cold')) not null default 'cold', "is_complete" boolean not null default true, "name" text null, "phone" text null, "email" text null, "city" text null, "state" text null, "pincode" text null, "address" text null, "message" text null, "details" jsonb null, "product_id" text null, "product_handle" text null, "product_title" text null, "monthly_bill" integer null, "estimated_kw" real null, "estimated_savings_year" integer null, "preferred_date" timestamptz null, "preferred_slot" text null, "source" text check ("source" in ('website_form', 'website_chat', 'whatsapp', 'admin_manual')) not null, "source_page" text null, "landing_page" text null, "referrer" text null, "utm_source" text null, "utm_medium" text null, "utm_campaign" text null, "utm_term" text null, "utm_content" text null, "consent" boolean not null default false, "consent_at" timestamptz null, "whatsapp_opt_in" boolean not null default false, "assigned_to" text null, "next_follow_up_at" timestamptz null, "last_contacted_at" timestamptz null, "transcript" jsonb null, "duplicate_count" integer not null default 0, "ip_hash" text null, "user_agent" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "lead_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_lead_reference_unique" ON "lead" ("reference") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_lead_deleted_at" ON "lead" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_lead_phone_type" ON "lead" ("phone", "type") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_lead_status" ON "lead" ("status") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_lead_created_at" ON "lead" ("created_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "lead_activity" ("id" text not null, "kind" text check ("kind" in ('created', 'status_changed', 'note', 'assigned', 'follow_up_set', 'contacted_whatsapp', 'contacted_call', 'merged_duplicate', 'updated')) not null, "from_status" text null, "to_status" text null, "note" text null, "user_id" text null, "lead_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "lead_activity_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_lead_activity_lead_id" ON "lead_activity" ("lead_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_lead_activity_deleted_at" ON "lead_activity" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "lead_activity" add constraint "lead_activity_lead_id_foreign" foreign key ("lead_id") references "lead" ("id") on update cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "lead_activity" drop constraint if exists "lead_activity_lead_id_foreign";`);

    this.addSql(`drop table if exists "chat_session" cascade;`);

    this.addSql(`drop table if exists "lead" cascade;`);

    this.addSql(`drop table if exists "lead_activity" cascade;`);
  }

}
