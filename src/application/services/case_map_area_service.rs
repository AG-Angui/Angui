use std::collections::BTreeSet;

use chrono::{SecondsFormat, Utc};
use sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, ConnectionTrait, DatabaseConnection, EntityTrait,
    IntoActiveModel, QueryFilter, QueryOrder, QuerySelect, QueryTrait, Set, TransactionTrait,
};
use serde_json::json;

use crate::{
    entities::{case_map_area_vertices, case_map_areas, cases, clues, task_assignments, tasks},
    error::ApiError,
    models::{
        AuthenticatedUser, CaseMapAreaResponse, CreateCaseMapAreaRequest, MapAreaVertexInput,
        MapAreaVertexResponse, ReviewCaseMapAreaRequest, UpdateCaseMapAreaRequest,
    },
    roles::CaseRole,
    services::{
        case_service::{new_id, require_case_role, write_audit},
        collaboration_space_service::publish_map_update,
    },
};

const AREA_TYPES: &[&str] = &["search", "searched", "risk", "rally"];
const MAX_VERTICES: usize = 200;

pub async fn list(
    db: &DatabaseConnection,
    auth: &AuthenticatedUser,
    case_id: &str,
) -> Result<Vec<CaseMapAreaResponse>, ApiError> {
    let role = require_case_role(
        db,
        &auth.id,
        case_id,
        &[CaseRole::Commander, CaseRole::Volunteer, CaseRole::Family],
    )
    .await?;
    if role == CaseRole::Family {
        return Ok(Vec::new());
    }
    let mut query =
        case_map_areas::Entity::find().filter(case_map_areas::Column::CaseId.eq(case_id));
    if role == CaseRole::Volunteer {
        let assigned_tasks = task_assignments::Entity::find()
            .select_only()
            .column(task_assignments::Column::TaskId)
            .inner_join(tasks::Entity)
            .filter(tasks::Column::CaseId.eq(case_id))
            .filter(task_assignments::Column::VolunteerUserId.eq(&auth.id))
            .into_query();
        query = query
            .filter(case_map_areas::Column::ArchivedAt.is_null())
            .filter(
                Condition::any()
                    .add(
                        Condition::all()
                            .add(case_map_areas::Column::Status.eq("approved"))
                            .add(
                                Condition::any()
                                    .add(case_map_areas::Column::TaskId.is_null())
                                    .add(
                                        case_map_areas::Column::TaskId.in_subquery(assigned_tasks),
                                    ),
                            ),
                    )
                    .add(
                        Condition::all()
                            .add(case_map_areas::Column::CreatedByUserId.eq(&auth.id))
                            .add(case_map_areas::Column::Status.is_in([
                                "candidate",
                                "pending_review",
                                "rejected",
                            ])),
                    ),
            );
    }
    let areas = query
        .order_by_desc(case_map_areas::Column::UpdatedAt)
        .order_by_asc(case_map_areas::Column::Id)
        .find_with_related(case_map_area_vertices::Entity)
        .order_by_asc(case_map_area_vertices::Column::VertexOrder)
        .all(db)
        .await?;
    Ok(areas
        .into_iter()
        .map(|(area, vertices)| {
            let can_read_review = role == CaseRole::Commander || area.created_by_user_id == auth.id;
            response(
                area,
                vertices.into_iter().map(vertex_response).collect(),
                can_read_review,
            )
        })
        .collect())
}

pub async fn create(
    db: &DatabaseConnection,
    auth: &AuthenticatedUser,
    case_id: &str,
    mut request: CreateCaseMapAreaRequest,
) -> Result<CaseMapAreaResponse, ApiError> {
    let role = require_case_role(
        db,
        &auth.id,
        case_id,
        &[CaseRole::Commander, CaseRole::Volunteer],
    )
    .await?;
    let shape = request.shape.take().unwrap_or_else(|| "polygon".to_owned());
    validate(&request, &shape)?;
    let tx = db.begin().await?;
    validate_links(&tx, auth, case_id, role, &request, false).await?;
    let now = now();
    let approved = role == CaseRole::Commander;
    let area = case_map_areas::ActiveModel {
        id: Set(new_id()),
        case_id: Set(case_id.to_owned()),
        area_type: Set(request.area_type),
        shape: Set(shape),
        radius_meters: Set(request.radius_meters),
        status: Set(if approved { "approved" } else { "candidate" }.to_owned()),
        title: Set(request.title.trim().to_owned()),
        description: Set(request.description),
        task_id: Set(request.task_id),
        clue_id: Set(request.clue_id),
        version: Set(1),
        created_by_user_id: Set(auth.id.clone()),
        reviewed_by_user_id: Set(approved.then(|| auth.id.clone())),
        reviewed_at: Set(approved.then(|| now.clone())),
        review_reason: Set(None),
        archived_at: Set(None),
        starts_at: Set(request.starts_at),
        ends_at: Set(request.ends_at),
        created_at: Set(now.clone()),
        updated_at: Set(now),
    }
    .insert(&tx)
    .await?;
    let vertices = insert_vertices(&tx, &area.id, request.vertices).await?;
    record_change(&tx, auth, None, &area, "case_map_area.created", None).await?;
    tx.commit().await?;
    Ok(response(area, vertices, true))
}

pub async fn update(
    db: &DatabaseConnection,
    auth: &AuthenticatedUser,
    case_id: &str,
    area_id: &str,
    request: UpdateCaseMapAreaRequest,
) -> Result<CaseMapAreaResponse, ApiError> {
    let role = require_case_role(
        db,
        &auth.id,
        case_id,
        &[CaseRole::Commander, CaseRole::Volunteer],
    )
    .await?;
    let area = find_area(db, case_id, area_id).await?;
    if role == CaseRole::Volunteer && area.created_by_user_id != auth.id {
        return Err(area_not_found());
    }
    check_version(&area, request.expected_version)?;
    let resubmission = role == CaseRole::Volunteer;
    if area.archived_at.is_some()
        || (resubmission
            && !matches!(
                area.status.as_str(),
                "candidate" | "pending_review" | "rejected"
            ))
    {
        return Err(ApiError::Conflict(
            "this map area cannot be edited".to_owned(),
        ));
    }
    if resubmission && request.task_id != area.task_id {
        return Err(ApiError::Validation(
            "a reported map area must stay linked to its original task".to_owned(),
        ));
    }
    let inherits_shape = request.shape.is_none();
    let shape = request.shape.unwrap_or_else(|| area.shape.clone());
    let input = CreateCaseMapAreaRequest {
        area_type: request.area_type,
        shape: None,
        radius_meters: request
            .radius_meters
            .or_else(|| inherits_shape.then_some(area.radius_meters).flatten()),
        title: request.title,
        description: request.description,
        vertices: request.vertices,
        task_id: request.task_id,
        clue_id: request.clue_id,
        starts_at: request.starts_at.or_else(|| area.starts_at.clone()),
        ends_at: request.ends_at.or_else(|| area.ends_at.clone()),
    };
    validate(&input, &shape)?;
    validate_links(db, auth, case_id, role, &input, resubmission).await?;
    let mut active = area.clone().into_active_model();
    active.area_type = Set(input.area_type.clone());
    active.shape = Set(shape);
    active.radius_meters = Set(input.radius_meters);
    active.title = Set(input.title.trim().to_owned());
    active.description = Set(input.description.clone());
    active.task_id = Set(input.task_id.clone());
    active.clue_id = Set(input.clue_id.clone());
    active.starts_at = Set(input.starts_at.clone());
    active.ends_at = Set(input.ends_at.clone());
    if resubmission {
        active.status = Set("candidate".to_owned());
        active.reviewed_by_user_id = Set(None);
        active.reviewed_at = Set(None);
        active.review_reason = Set(None);
    }
    let tx = db.begin().await?;
    let updated = update_at_version(&tx, &area, active).await?;
    if resubmission {
        validate_links(&tx, auth, case_id, role, &input, true).await?;
    }
    case_map_area_vertices::Entity::delete_many()
        .filter(case_map_area_vertices::Column::AreaId.eq(area_id))
        .exec(&tx)
        .await?;
    let vertices = insert_vertices(&tx, area_id, input.vertices).await?;
    let event = if resubmission {
        "case_map_area.resubmitted"
    } else {
        "case_map_area.updated"
    };
    record_change(&tx, auth, Some(&area), &updated, event, None).await?;
    tx.commit().await?;
    Ok(response(updated, vertices, true))
}

pub(crate) async fn link_new_task(
    db: &impl ConnectionTrait,
    auth: &AuthenticatedUser,
    case_id: &str,
    area_id: &str,
    expected_version: i32,
    task_id: &str,
) -> Result<(), ApiError> {
    let area = find_area(db, case_id, area_id).await?;
    check_version(&area, expected_version)?;
    if area.area_type != "search"
        || area.status != "approved"
        || area.archived_at.is_some()
        || area.task_id.is_some()
    {
        return Err(ApiError::Conflict(
            "task creation requires an approved, unassigned search area".to_owned(),
        ));
    }
    let mut active = area.clone().into_active_model();
    active.task_id = Set(Some(task_id.to_owned()));
    let updated = update_at_version(db, &area, active).await?;
    record_change(
        db,
        auth,
        Some(&area),
        &updated,
        "case_map_area.task_linked",
        None,
    )
    .await
}

pub async fn review(
    db: &DatabaseConnection,
    auth: &AuthenticatedUser,
    case_id: &str,
    area_id: &str,
    request: ReviewCaseMapAreaRequest,
) -> Result<CaseMapAreaResponse, ApiError> {
    require_case_role(db, &auth.id, case_id, &[CaseRole::Commander]).await?;
    let reason = request.reason.trim();
    if reason.is_empty()
        || !matches!(
            request.action.as_str(),
            "approve" | "reject" | "return" | "archive"
        )
    {
        return Err(ApiError::Validation(
            "action must be approve, reject, return, or archive and reason is required".to_owned(),
        ));
    }
    let area = find_area(db, case_id, area_id).await?;
    check_version(&area, request.expected_version)?;
    let archiving = request.action == "archive";
    if area.archived_at.is_some()
        || (!archiving && !matches!(area.status.as_str(), "candidate" | "pending_review"))
    {
        return Err(ApiError::Conflict(
            "this map area cannot be reviewed or archived again".to_owned(),
        ));
    }
    let mut active = area.clone().into_active_model();
    if archiving {
        active.archived_at = Set(Some(now()));
    } else {
        active.status = Set(if request.action == "approve" {
            "approved"
        } else {
            "rejected"
        }
        .to_owned());
        active.reviewed_by_user_id = Set(Some(auth.id.clone()));
        active.reviewed_at = Set(Some(now()));
        active.review_reason = Set(Some(reason.to_owned()));
    }
    let tx = db.begin().await?;
    let updated = update_at_version(&tx, &area, active).await?;
    let vertices = case_map_area_vertices::Entity::find()
        .filter(case_map_area_vertices::Column::AreaId.eq(area_id))
        .order_by_asc(case_map_area_vertices::Column::VertexOrder)
        .all(&tx)
        .await?
        .into_iter()
        .map(vertex_response)
        .collect();
    let event = if archiving {
        "case_map_area.archived"
    } else {
        "case_map_area.reviewed"
    };
    record_change(
        &tx,
        auth,
        Some(&area),
        &updated,
        event,
        Some((&request.action, reason)),
    )
    .await?;
    tx.commit().await?;
    Ok(response(updated, vertices, true))
}

async fn find_area(
    db: &impl ConnectionTrait,
    case_id: &str,
    area_id: &str,
) -> Result<case_map_areas::Model, ApiError> {
    case_map_areas::Entity::find_by_id(area_id)
        .filter(case_map_areas::Column::CaseId.eq(case_id))
        .one(db)
        .await?
        .ok_or_else(area_not_found)
}

fn area_not_found() -> ApiError {
    ApiError::NotFound("map area was not found".to_owned())
}

fn check_version(area: &case_map_areas::Model, expected_version: i32) -> Result<(), ApiError> {
    if area.version == expected_version {
        return Ok(());
    }
    Err(ApiError::Conflict(format!(
        "map area version is {}, expected {expected_version}",
        area.version,
    )))
}

async fn update_at_version(
    db: &impl ConnectionTrait,
    area: &case_map_areas::Model,
    mut active: case_map_areas::ActiveModel,
) -> Result<case_map_areas::Model, ApiError> {
    let next_version = area.version.checked_add(1).ok_or(ApiError::Internal)?;
    active.version = Set(next_version);
    active.updated_at = Set(now());
    let update = case_map_areas::Entity::update_many()
        .set(active)
        .filter(case_map_areas::Column::Id.eq(&area.id))
        .filter(case_map_areas::Column::CaseId.eq(&area.case_id))
        .filter(case_map_areas::Column::Version.eq(area.version))
        .exec(db)
        .await?;
    if update.rows_affected != 1 {
        return Err(ApiError::Conflict(
            "map area changed while this request was in progress".to_owned(),
        ));
    }
    find_area(db, &area.case_id, &area.id).await
}

async fn validate_links(
    db: &impl ConnectionTrait,
    auth: &AuthenticatedUser,
    case_id: &str,
    role: CaseRole,
    request: &CreateCaseMapAreaRequest,
    resubmission: bool,
) -> Result<(), ApiError> {
    let task = match &request.task_id {
        Some(id) => Some(
            tasks::Entity::find_by_id(id)
                .filter(tasks::Column::CaseId.eq(case_id))
                .one(db)
                .await?
                .ok_or_else(|| {
                    ApiError::Validation("task_id must reference a task in this case".to_owned())
                })?,
        ),
        None => None,
    };
    if let Some(id) = &request.clue_id {
        let clue = clues::Entity::find_by_id(id)
            .filter(clues::Column::CaseId.eq(case_id))
            .one(db)
            .await?
            .ok_or_else(|| {
                ApiError::Validation("clue_id must reference a clue in this case".to_owned())
            })?;
        if role == CaseRole::Volunteer
            && task
                .as_ref()
                .and_then(|task| task.source_clue_id.as_deref())
                != Some(clue.id.as_str())
            && clue.created_by_user_id.as_deref() != Some(&auth.id)
        {
            return Err(ApiError::Validation(
                "clue_id must reference your report or the task's source clue".to_owned(),
            ));
        }
    }
    if role != CaseRole::Volunteer {
        return Ok(());
    }
    if request.area_type != "searched" {
        return Err(ApiError::Forbidden(
            "volunteers can only report an area they searched".to_owned(),
        ));
    }
    let task = task.ok_or_else(|| {
        ApiError::Validation("a volunteer's searched area requires a task_id".to_owned())
    })?;
    if task_assignments::Entity::find_by_id((task.id, auth.id.clone()))
        .one(db)
        .await?
        .is_none()
    {
        return Err(ApiError::Forbidden(
            "you must be assigned to the task to report a searched area".to_owned(),
        ));
    }
    if !matches!(task.status.as_str(), "accepted" | "active" | "blocked")
        && !(resubmission && task.status == "completed")
    {
        return Err(ApiError::Conflict(
            "this task does not currently accept searched area reports".to_owned(),
        ));
    }
    if !cases::Entity::find_by_id(case_id)
        .one(db)
        .await?
        .is_some_and(|case| case.status == "active")
    {
        return Err(ApiError::Conflict(
            "searched areas can only be reported for an active case".to_owned(),
        ));
    }
    Ok(())
}

fn validate(request: &CreateCaseMapAreaRequest, shape: &str) -> Result<(), ApiError> {
    if !AREA_TYPES.contains(&request.area_type.as_str()) {
        return Err(ApiError::Validation(
            "area_type must be search, searched, risk, or rally".to_owned(),
        ));
    }
    if request.title.trim().is_empty() || request.title.trim().chars().count() > 200 {
        return Err(ApiError::Validation(
            "title must be between 1 and 200 characters".to_owned(),
        ));
    }
    let vertex_count = request.vertices.len();
    let valid_count = match shape {
        "polygon" => (3..=MAX_VERTICES).contains(&vertex_count),
        "polyline" => (2..=MAX_VERTICES).contains(&vertex_count),
        "point" | "circle" => vertex_count == 1,
        _ => {
            return Err(ApiError::Validation(
                "shape must be polygon, point, polyline, or circle".to_owned(),
            ));
        }
    };
    if !valid_count {
        return Err(ApiError::Validation(format!(
            "invalid vertex count for {shape}"
        )));
    }
    for vertex in &request.vertices {
        if !(-90.0..=90.0).contains(&vertex.latitude)
            || !(-180.0..=180.0).contains(&vertex.longitude)
        {
            return Err(ApiError::Validation(
                "map area coordinates are invalid".to_owned(),
            ));
        }
    }
    let mut distinct = Vec::<(f64, f64)>::new();
    for vertex in &request.vertices {
        let coordinate = (vertex.latitude, vertex.longitude);
        if !distinct.contains(&coordinate) {
            distinct.push(coordinate);
        }
    }
    if (shape == "polygon" && distinct.len() < 3) || (shape == "polyline" && distinct.len() < 2) {
        return Err(ApiError::Validation(format!(
            "{shape} requires distinct vertices"
        )));
    }
    match (shape, request.radius_meters) {
        ("circle", Some(radius)) if radius.is_finite() && radius > 0.0 => {}
        ("circle", _) => {
            return Err(ApiError::Validation(
                "a circle requires a positive radius_meters".to_owned(),
            ));
        }
        (_, Some(_)) => {
            return Err(ApiError::Validation(
                "radius_meters is only valid for circles".to_owned(),
            ));
        }
        (_, None) => {}
    }
    Ok(())
}

async fn insert_vertices(
    db: &impl ConnectionTrait,
    area_id: &str,
    vertices: Vec<MapAreaVertexInput>,
) -> Result<Vec<MapAreaVertexResponse>, ApiError> {
    let models =
        vertices
            .iter()
            .enumerate()
            .map(|(order, vertex)| case_map_area_vertices::ActiveModel {
                area_id: Set(area_id.to_owned()),
                vertex_order: Set(order as i32),
                latitude: Set(vertex.latitude),
                longitude: Set(vertex.longitude),
            });
    case_map_area_vertices::Entity::insert_many(models)
        .exec_without_returning(db)
        .await?;
    Ok(vertices
        .into_iter()
        .enumerate()
        .map(|(order, vertex)| MapAreaVertexResponse {
            vertex_order: order as i32,
            latitude: vertex.latitude,
            longitude: vertex.longitude,
        })
        .collect())
}

async fn record_change(
    db: &impl ConnectionTrait,
    auth: &AuthenticatedUser,
    previous: Option<&case_map_areas::Model>,
    area: &case_map_areas::Model,
    action: &str,
    review: Option<(&str, &str)>,
) -> Result<(), ApiError> {
    write_audit(
        db,
        Some(area.case_id.clone()),
        auth,
        action,
        "case_map_area",
        area.id.clone(),
        Some(json!({
            "status": display_status(area),
            "previous_status": previous.map(display_status),
            "version": area.version,
            "shape": area.shape,
            "task_id": area.task_id,
            "previous_task_id": previous.and_then(|item| item.task_id.as_deref()),
            "action": review.map(|(action, _)| action),
            "reason": review.map(|(_, reason)| reason),
        })),
    )
    .await?;
    let mut recipients = BTreeSet::from([area.created_by_user_id.clone()]);
    let mut broadcast = false;
    for visible in previous.into_iter().chain(std::iter::once(area)) {
        if visible.status != "approved" || visible.archived_at.is_some() {
            continue;
        }
        if let Some(task_id) = &visible.task_id {
            let assignments = task_assignments::Entity::find()
                .inner_join(tasks::Entity)
                .filter(task_assignments::Column::TaskId.eq(task_id))
                .filter(tasks::Column::CaseId.eq(&area.case_id))
                .all(db)
                .await?;
            recipients.extend(assignments.into_iter().map(|item| item.volunteer_user_id));
        } else {
            broadcast = true;
        }
    }
    publish_map_update(db, &area.case_id, broadcast, recipients, &area.updated_at).await
}

fn now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn display_status(area: &case_map_areas::Model) -> &str {
    if area.archived_at.is_some() {
        "archived"
    } else {
        &area.status
    }
}

fn vertex_response(vertex: case_map_area_vertices::Model) -> MapAreaVertexResponse {
    MapAreaVertexResponse {
        vertex_order: vertex.vertex_order,
        latitude: vertex.latitude,
        longitude: vertex.longitude,
    }
}

fn response(
    area: case_map_areas::Model,
    vertices: Vec<MapAreaVertexResponse>,
    can_read_review: bool,
) -> CaseMapAreaResponse {
    CaseMapAreaResponse {
        status: display_status(&area).to_owned(),
        id: area.id,
        case_id: area.case_id,
        area_type: area.area_type,
        shape: area.shape,
        radius_meters: area.radius_meters,
        title: area.title,
        description: area.description,
        task_id: area.task_id,
        clue_id: area.clue_id,
        created_by_user_id: area.created_by_user_id,
        reviewed_by_user_id: area.reviewed_by_user_id.filter(|_| can_read_review),
        reviewed_at: area.reviewed_at,
        review_reason: area.review_reason.filter(|_| can_read_review),
        archived_at: area.archived_at,
        version: area.version,
        vertices,
        starts_at: area.starts_at,
        ends_at: area.ends_at,
        created_at: area.created_at,
        updated_at: area.updated_at,
    }
}
