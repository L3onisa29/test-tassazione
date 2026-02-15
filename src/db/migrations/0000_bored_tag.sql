CREATE TABLE `tax_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`stripe_payment_intent_id` text NOT NULL,
	`stripe_charge_id` text,
	`stripe_refund_id` text,
	`event_type` text DEFAULT 'payment_succeeded' NOT NULL,
	`tax_regime` text NOT NULL,
	`customer_country` text,
	`customer_vat_id` text,
	`is_b2b` integer DEFAULT false NOT NULL,
	`subtotal_amount_cents` integer DEFAULT 0 NOT NULL,
	`tax_amount_cents` integer DEFAULT 0 NOT NULL,
	`total_amount_cents` integer DEFAULT 0 NOT NULL,
	`tax_rate_percent` real DEFAULT 0 NOT NULL,
	`tax_code` text,
	`oss_country_code` text,
	`vat_validated_at` text,
	`vat_validation_provider` text,
	`vat_validation_status` text,
	`vat_validation_response` text,
	`classification_snapshot` text,
	`stripe_created_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_tax_regime` ON `tax_transactions` (`tax_regime`);--> statement-breakpoint
CREATE INDEX `idx_oss_quarter` ON `tax_transactions` (`oss_country_code`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_reverse_validation` ON `tax_transactions` (`tax_regime`,`vat_validated_at`);--> statement-breakpoint
CREATE INDEX `idx_tax_payment_intent` ON `tax_transactions` (`stripe_payment_intent_id`);