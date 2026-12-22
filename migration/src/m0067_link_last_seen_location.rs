use sea_orm_migration::prelude::*;

pub struct Migration;

impl MigrationName for Migration {
    fn name(&self) -> &str {
        "m0067_link_last_seen_location"
    }
}

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .alter_table(
                Table::alter()
                    .table(Alias::new("elder_profiles"))
                    .add_column(ColumnDef::new(Alias::new("last_seen_location_id")).string_len(36))
                    .to_owned(),
            )
            .await
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        crate::ensure_rollback_is_safe(
            manager,
            &[(
                "linked last-seen location would be lost",
                "SELECT id FROM elder_profiles WHERE last_seen_location_id IS NOT NULL LIMIT 1",
            )],
        )
        .await?;
        manager
            .alter_table(
                Table::alter()
                    .table(Alias::new("elder_profiles"))
                    .drop_column(Alias::new("last_seen_location_id"))
                    .to_owned(),
            )
            .await
    }
}
