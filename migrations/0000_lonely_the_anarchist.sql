CREATE TABLE "allowed_ips" (
	"id" serial PRIMARY KEY NOT NULL,
	"ip" text NOT NULL,
	"label" text,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "allowed_ips_ip_unique" UNIQUE("ip")
);
--> statement-breakpoint
CREATE TABLE "guest_access_codes" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"user_id" integer NOT NULL,
	"duration_days" integer NOT NULL,
	"status" text DEFAULT 'unused' NOT NULL,
	"activated_at" timestamp,
	"expires_at" timestamp,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "pms_guests" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"room_number" text NOT NULL,
	"guest_last_name" text NOT NULL,
	"guest_first_name" text,
	"reservation_id" text,
	"check_in_date" timestamp DEFAULT now(),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "service_buttons" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"label" text NOT NULL,
	"button_image" text,
	"button_url" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password" text NOT NULL,
	"role" text DEFAULT 'hotel' NOT NULL,
	"hotel_name" text,
	"logo_url" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"parent_user_id" integer,
	"landing_page_enabled" boolean DEFAULT false NOT NULL,
	"landing_image_1" text,
	"landing_image_2" text,
	"landing_image_3" text,
	"webrtc_button_image" text,
	"webrtc_url" text,
	"pms_enabled" boolean DEFAULT false NOT NULL,
	"pms_host" text,
	"pms_port" integer,
	"pms_type" text,
	"opera_gateway_url" text,
	"opera_client_id" text,
	"opera_client_secret" text,
	"opera_enterprise_id" text,
	"opera_hotel_id" text,
	"opera_app_key" text,
	"opera_webhook_token" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "video_shares" (
	"id" serial PRIMARY KEY NOT NULL,
	"video_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "video_shares_video_id_user_id_unique" UNIQUE("video_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "videos" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"youtube_url" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"image_url" text,
	"language" text DEFAULT 'English' NOT NULL,
	"category" text DEFAULT 'Action' NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"last_checked_at" timestamp,
	"created_at" timestamp DEFAULT now()
);
