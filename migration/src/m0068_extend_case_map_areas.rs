use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let columns = [
            ColumnDef::new(Alias::new("shape"))
                .string_len(20)
                .not_null()
                .default("polygon")
                .to_owned(),
            ColumnDef::new(Alias::new("radius_meters"))
                .double()
                .to_owned(),
            ColumnDef::new(Alias::new("review_reason"))
                .text()
                .to_owned(),
            ColumnDef::new(Alias::new("archived_at"))
                .string_len(40)
                .to_owned(),
        ];
        for column in columns {
            manager
                .alter_table(
                    Table::alter()
                        .table(Alias::new("case_map_areas"))
                        .add_column(column)
                        .to_owned(),
                )
                .await?;
        }
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        crate::ensure_rollback_is_safe(
            manager,
            &[(
                "map annotation shape, review reason, or archival state would be lost",
                "SELECT id FROM case_map_areas WHERE shape <> 'polygon' OR radius_meters IS NOT NULL OR review_reason IS NOT NULL OR archived_at IS NOT NULL LIMIT 1",
            )],
        )
        .await?;
        for column in ["archived_at", "review_reason", "radius_meters", "shape"] {
            manager
                .alter_table(
                    Table::alter()
                        .table(Alias::new("case_map_areas"))
                        .drop_column(Alias::new(column))
                        .to_owned(),
                )
                .await?;
        }
        Ok(())
    }
}
