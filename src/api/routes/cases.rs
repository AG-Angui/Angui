use std::time::Duration;

use actix_web::{Error, HttpResponse, http::header, web};
use futures_util::stream;
use serde_json::json;
use tokio::sync::mpsc;

use crate::{
    app_state::AppState,
    error::ApiError,
    models::{
        AddCaseMemberRequest, AuthenticatedUser, CaseMapItem, CaseMapViewResponse, CasePoiQuery,
        CasePoiRouteQuery, CaseResourceConfigurationResponse, CreateCaseRequest,
        CreateCaseSourceRecordRequest, CreateClueDraftRequest, CreateClueRequest,
        CreateSummaryDraftRequest, CreateTaskRequest, ReviewClueDraftRequest,
        ReviewSummaryDraftRequest, TaskListQuery, UpdateCaseStatusRequest,
        UpdateElderProfileRequest,
    },
    roles::CaseRole,
    services::case_service,
};

pub fn configure(config: &mut web::ServiceConfig) {
    config.service(
        web::scope("/cases")
            .route("", web::get().to(list_cases))
            .route("", web::post().to(create_case))
            .route("/command-intake", web::get().to(list_command_intake))
            .route("/{case_id}/accept-command", web::post().to(accept_command))
            .route("/{case_id}", web::get().to(get_case))
            .route("/{case_id}/status", web::patch().to(update_case_status))
            .route(
                "/{case_id}/elder-profile",
                web::patch().to(update_elder_profile),
            )
            .route("/{case_id}/clues", web::get().to(list_clues))
            .route("/{case_id}/clues", web::post().to(create_clue))
            .route("/{case_id}/locations", web::get().to(list_locations))
            .route("/{case_id}/tasks", web::get().to(list_tasks))
            .route("/{case_id}/tasks", web::post().to(create_task))
            .route("/{case_id}/map-view", web::get().to(get_map_view))
            .route("/{case_id}/map-areas", web::get().to(list_map_areas))
            .route("/{case_id}/map-areas", web::post().to(create_map_area))
            .route(
                "/{case_id}/map-areas/{area_id}",
                web::patch().to(update_map_area),
            )
            .route(
                "/{case_id}/map-areas/{area_id}/review",
                web::patch().to(review_map_area),
            )
            .route("/{case_id}/summary", web::get().to(get_case_summary))
            .route(
                "/{case_id}/public-progress",
                web::get().to(get_public_progress),
            )
            .route("/{case_id}/clue-drafts", web::get().to(list_clue_drafts))
            .route("/{case_id}/clue-drafts", web::post().to(create_clue_drafts))
            .route(
                "/{case_id}/source-records",
                web::get().to(list_source_records),
            )
            .route(
                "/{case_id}/source-records",
                web::post().to(create_source_record),
            )
            .route(
                "/{case_id}/clue-drafts/{draft_id}/review",
                web::patch().to(review_clue_draft),
            )
            .route("/{case_id}/pois", web::get().to(list_case_pois))
            .route("/{case_id}/pois/route", web::get().to(get_case_poi_route))
            .route(
                "/{case_id}/summary-drafts",
                web::get().to(get_latest_summary_draft),
            )
            .route(
                "/{case_id}/summary-drafts",
                web::post().to(create_summary_draft),
            )
            .route(
                "/{case_id}/summary-drafts/versions",
                web::get().to(list_summary_draft_versions),
            )
            .route(
                "/{case_id}/summary-drafts/published",
                web::get().to(list_published_summary_versions_for_volunteer),
            )
            .route(
                "/{case_id}/summary-drafts/{from_id}/diff/{to_id}",
                web::get().to(diff_summary_draft_versions),
            )
            .route(
                "/{case_id}/summary-drafts/{draft_id}/review",
                web::patch().to(review_summary_draft),
            )
            .route(
                "/{case_id}/archive-drafts",
                web::post().to(create_archive_draft),
            )
            .route(
                "/{case_id}/resource-configuration",
                web::get().to(get_resource_configuration),
            )
            .route("/{case_id}/attachments", web::post().to(create_attachment))
            .route(
                "/{case_id}/attachments/{attachment_id}",
                web::get().to(download_attachment),
            )
            .route(
                "/{case_id}/members/candidate",
                web::post().to(find_case_member_candidate),
            )
            .route("/{case_id}/members", web::get().to(list_case_members))
            .route("/{case_id}/members", web::post().to(add_case_member)),
    );
}

async fn list_locations(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok()
        .json(crate::services::location_service::list(&state.db, &auth, &case_id).await?))
}

async fn list_map_areas(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok()
        .json(crate::services::case_map_area_service::list(&state.db, &auth, &case_id).await?))
}

async fn create_map_area(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
    request: web::Json<crate::models::CreateCaseMapAreaRequest>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Created().json(
        crate::services::case_map_area_service::create(
            &state.db,
            &auth,
            &case_id,
            request.into_inner(),
        )
        .await?,
    ))
}

async fn update_map_area(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    path: web::Path<(String, String)>,
    request: web::Json<crate::models::UpdateCaseMapAreaRequest>,
) -> Result<HttpResponse, ApiError> {
    let (case_id, area_id) = path.into_inner();
    Ok(HttpResponse::Ok().json(
        crate::services::case_map_area_service::update(
            &state.db,
            &auth,
            &case_id,
            &area_id,
            request.into_inner(),
        )
        .await?,
    ))
}

async fn review_map_area(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    path: web::Path<(String, String)>,
    request: web::Json<crate::models::ReviewCaseMapAreaRequest>,
) -> Result<HttpResponse, ApiError> {
    let (case_id, area_id) = path.into_inner();
    Ok(HttpResponse::Ok().json(
        crate::services::case_map_area_service::review(
            &state.db,
            &auth,
            &case_id,
            &area_id,
            request.into_inner(),
        )
        .await?,
    ))
}

async fn list_command_intake(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(case_service::list_command_intake(&state.db, &auth).await?))
}

async fn accept_command(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok()
        .json(case_service::accept_command_case(&state.db, &auth, &case_id).await?))
}

async fn find_case_member_candidate(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
    request: web::Json<AddCaseMemberRequest>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        case_service::find_case_member_candidate(&state.db, &auth, &case_id, &request).await?,
    ))
}

async fn list_case_members(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(case_service::list_case_members(&state.db, &auth, &case_id).await?))
}

async fn get_resource_configuration(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    case_service::require_case_role(
        &state.db,
        &auth.id,
        &case_id,
        &[CaseRole::Family, CaseRole::Commander, CaseRole::Volunteer],
    )
    .await?;
    Ok(HttpResponse::Ok().json(CaseResourceConfigurationResponse {
        attachment_max_image_bytes: state.attachment_max_image_bytes,
        attachment_max_per_case: state.attachment_max_per_case,
        case_place_types: state.case_place_types.clone(),
    }))
}

async fn create_attachment(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    multipart: actix_multipart::Multipart,
) -> Result<HttpResponse, ApiError> {
    let (filename, content_type, bytes) =
        crate::services::case_resource_service::read_single_image_upload(
            multipart,
            state.attachment_max_image_bytes,
        )
        .await?;
    let attachment = crate::services::case_resource_service::store_image_attachment(
        &state.db,
        &auth,
        &case_id,
        crate::services::case_resource_service::AttachmentUpload {
            filename: &filename,
            declared_content_type: &content_type,
            bytes: &bytes,
        },
        crate::services::case_resource_service::AttachmentStorage {
            directory: &state.attachment_storage_directory,
            max_image_bytes: state.attachment_max_image_bytes,
            max_attachments_per_case: state.attachment_max_per_case,
        },
    )
    .await?;
    Ok(HttpResponse::Created().json(attachment))
}

async fn create_archive_draft(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    let draft = crate::services::case_collaboration_service::create_archive_draft(
        &state.db,
        &auth,
        &case_id,
        &state.ai_gateway,
    )
    .await?;
    Ok(HttpResponse::Created().json(draft))
}

async fn create_source_record(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    request: web::Json<CreateCaseSourceRecordRequest>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Created().json(
        crate::services::case_collaboration_service::create_case_source_record(
            &state.db,
            &auth,
            &case_id,
            request.into_inner(),
        )
        .await?,
    ))
}

async fn list_source_records(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::list_case_source_records(
            &state.db, &auth, &case_id,
        )
        .await?,
    ))
}

async fn download_attachment(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    path: web::Path<(String, String)>,
) -> Result<HttpResponse, ApiError> {
    let (case_id, attachment_id) = path.into_inner();
    let attachment = crate::services::case_resource_service::load_attachment_for_download(
        &state.db,
        &auth,
        &case_id,
        &attachment_id,
        &state.attachment_storage_directory,
    )
    .await?;
    Ok(HttpResponse::Ok()
        .insert_header((header::CONTENT_TYPE, attachment.content_type))
        .insert_header((header::X_CONTENT_TYPE_OPTIONS, "nosniff"))
        .insert_header((header::CACHE_CONTROL, "no-store, private"))
        .insert_header((
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{}\"", attachment.filename),
        ))
        .body(attachment.bytes))
}

async fn list_cases(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
) -> Result<HttpResponse, ApiError> {
    let cases = case_service::list_cases(&state.db, &auth).await?;
    Ok(HttpResponse::Ok().json(cases))
}

async fn create_case(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    request: web::Json<CreateCaseRequest>,
) -> Result<HttpResponse, ApiError> {
    let case = case_service::create_case(&state.db, &auth, request.into_inner()).await?;
    Ok(HttpResponse::Created().json(case))
}

async fn get_case(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    let case = case_service::get_case(&state.db, &auth, &case_id).await?;
    Ok(HttpResponse::Ok().json(case))
}

async fn get_map_view(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    let detail = case_service::get_case(&state.db, &auth, &case_id).await?;
    let task_items =
        crate::services::task_service::list_map_tasks(&state.db, &auth, &case_id).await?;
    let mut items = Vec::new();
    if detail.access_role != CaseRole::Volunteer
        && let Some(location_text) = detail.elder_profile.last_seen_location
    {
        let location = crate::services::location_service::last_seen(&state.db, &case_id).await?;
        let precise = location
            .as_ref()
            .filter(|_| detail.access_role == CaseRole::Commander);
        items.push(CaseMapItem {
            location_id: location.as_ref().map(|location| location.id.clone()),
            id: format!("case:{}:last-seen", detail.id),
            object_type: "last_seen".to_owned(),
            display_name: None,
            longitude: precise.and_then(|location| location.longitude),
            latitude: precise.and_then(|location| location.latitude),
            location_text: Some(location_text),
            location_precision: precise.map_or_else(
                || "unknown".to_owned(),
                |location| location.location_precision.clone(),
            ),
            source: "case_profile".to_owned(),
            occurred_at: detail.elder_profile.last_seen_at,
            reported_at: None,
            notes: None,
            review_status: "pending_review".to_owned(),
            related_task_id: None,
            updated_at: detail.updated_at.clone(),
        });
    }
    // Project every visible clue that supplies a location. This deliberately
    // includes older records with coordinates that predate `location_kind`;
    // otherwise their valid positions disappear from the map.
    items.extend(
        detail
            .clues
            .iter()
            .filter(|clue| {
                (detail.access_role == CaseRole::Commander
                    || clue.location_kind.is_some()
                    || (clue.longitude.is_some() && clue.latitude.is_some()))
                    && (clue.location_text.is_some()
                        || (clue.longitude.is_some() && clue.latitude.is_some()))
                    && (detail.access_role == CaseRole::Commander || clue.status == "confirmed")
            })
            .map(|clue| CaseMapItem {
                location_id: clue.location_id.clone(),
                id: clue.id.clone(),
                object_type: if clue
                    .raw_record_reference
                    .as_deref()
                    .is_some_and(|reference| reference.starts_with("legacy-place-type:"))
                {
                    "place"
                } else {
                    "clue"
                }
                .to_owned(),
                display_name: Some(clue.content.clone()),
                longitude: clue.longitude,
                latitude: clue.latitude,
                location_text: clue.location_text.clone(),
                location_precision: clue
                    .location_precision
                    .clone()
                    .unwrap_or_else(|| "unknown".to_owned()),
                source: clue.source_type.clone(),
                occurred_at: clue.occurred_at.clone(),
                reported_at: Some(clue.reported_at.clone()),
                notes: (detail.access_role == CaseRole::Commander)
                    .then(|| clue.next_action.clone())
                    .flatten(),
                review_status: clue.status.clone(),
                related_task_id: None,
                updated_at: clue.updated_at.clone(),
            }),
    );
    items.extend(task_items.into_iter().map(|task| {
        CaseMapItem {
            location_id: task.location_id.clone(),
            id: task.id.clone(),
            object_type: "task".to_owned(),
            display_name: Some(task.title),
            longitude: task.longitude,
            latitude: task.latitude,
            location_text: Some(task.area_text),
            location_precision: task
                .location
                .as_ref()
                .and_then(|location| location.location_precision.clone())
                .unwrap_or_else(|| "unknown".to_owned()),
            source: "task".to_owned(),
            occurred_at: Some(task.due_at),
            reported_at: Some(task.created_at),
            notes: task.background,
            review_status: task.status,
            related_task_id: Some(task.id),
            updated_at: task.updated_at,
        }
    }));
    // Keep the same newest-first order used by the clue timeline. Stable
    // fallback fields make records with only a report timestamp predictable.
    items.sort_by(|left, right| {
        right
            .occurred_at
            .as_deref()
            .or(right.reported_at.as_deref())
            .or(Some(right.updated_at.as_str()))
            .cmp(
                &left
                    .occurred_at
                    .as_deref()
                    .or(left.reported_at.as_deref())
                    .or(Some(left.updated_at.as_str())),
            )
    });
    let mut areas =
        crate::services::case_map_area_service::list(&state.db, &auth, &case_id).await?;
    areas.retain(|area| area.archived_at.is_none());
    Ok(HttpResponse::Ok().json(CaseMapViewResponse { items, areas }))
}

async fn get_case_summary(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_summary_service::get_case_summary(&state.db, &auth, &case_id).await?,
    ))
}

async fn get_public_progress(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::get_public_progress(
            &state.db, &auth, &case_id,
        )
        .await?,
    ))
}

async fn create_clue_drafts(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
    request: web::Json<CreateClueDraftRequest>,
) -> Result<HttpResponse, ApiError> {
    let case_id = case_id.into_inner();
    case_service::require_case_role(
        &state.db,
        &auth.id,
        &case_id,
        &[CaseRole::Family, CaseRole::Commander, CaseRole::Volunteer],
    )
    .await?;
    let (execution, started) =
        crate::services::ai_execution_service::start_case_execution(&state.db, &auth, "clue_draft")
            .await?;
    let request = request.into_inner();
    let execution_id = execution.execution_id.clone();
    let (sender, receiver) = mpsc::channel(8);
    let _ = sender.try_send(sse_event(
        "started",
        json!({ "execution_id": execution_id, "event_id": started.event_id, "workflow": execution.workflow, "stage": "queued" }),
    ));
    tokio::spawn(async move {
        for stage in ["preparing", "generating"] {
            if let Ok(event) = crate::services::ai_execution_service::advance_execution(
                &state.db,
                &auth,
                &execution.execution_id,
                stage,
            )
            .await
            {
                let _ = sender.send(sse_event("progress", json!(event))).await;
            }
        }
        let event = match crate::services::case_collaboration_service::create_clue_drafts(
            &state.db,
            &auth,
            &case_id,
            request,
            &state.ai_gateway,
        )
        .await
        {
            Ok(drafts) => {
                let fallback_used = drafts
                    .iter()
                    .any(|draft| draft.degradation_status.contains("fallback"));
                let stage = if fallback_used {
                    "fallback"
                } else {
                    "validating"
                };
                if let Ok(event) = crate::services::ai_execution_service::advance_execution(
                    &state.db,
                    &auth,
                    &execution.execution_id,
                    stage,
                )
                .await
                {
                    let _ = sender.send(sse_event("progress", json!(event))).await;
                }
                let _ = crate::services::ai_execution_service::complete_execution(
                    &state.db,
                    &auth,
                    &execution.execution_id,
                    "draft_ready",
                    fallback_used,
                )
                .await;
                sse_event("completed", json!(drafts))
            }
            Err(_) => {
                let _ = crate::services::ai_execution_service::fail_execution(
                    &state.db,
                    &auth,
                    &execution.execution_id,
                    "processing_failed",
                )
                .await;
                sse_event(
                    "error",
                    json!({ "message": "AI 草稿未能完成，请重试或改用人工流程。" }),
                )
            }
        };
        let _ = sender.send(event).await;
    });
    Ok(sse_response(receiver))
}

async fn list_clue_drafts(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::list_clue_drafts(&state.db, &auth, &case_id)
            .await?,
    ))
}

async fn review_clue_draft(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    path: web::Path<(String, String)>,
    request: web::Json<ReviewClueDraftRequest>,
) -> Result<HttpResponse, ApiError> {
    let (case_id, draft_id) = path.into_inner();
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::review_clue_draft(
            &state.db,
            &auth,
            &case_id,
            &draft_id,
            request.into_inner(),
        )
        .await?,
    ))
}

async fn list_case_pois(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
    query: web::Query<CasePoiQuery>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::list_case_pois(
            &state.db,
            &auth,
            &case_id,
            query.into_inner(),
            &state.amap_service,
            &state.poi_selection_token_secret,
        )
        .await?,
    ))
}

async fn get_case_poi_route(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
    query: web::Query<CasePoiRouteQuery>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::get_case_poi_route(
            &state.db,
            &auth,
            &case_id,
            query.into_inner(),
            &state.amap_service,
            &state.poi_selection_token_secret,
        )
        .await?,
    ))
}

async fn create_summary_draft(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
    request: web::Json<CreateSummaryDraftRequest>,
) -> Result<HttpResponse, ApiError> {
    let case_id = case_id.into_inner();
    let request = request.into_inner();
    if request.content.is_some() {
        return Ok(HttpResponse::Created().json(
            crate::services::case_collaboration_service::create_summary_draft(
                &state.db,
                &auth,
                &case_id,
                request,
                &state.ai_gateway,
            )
            .await?,
        ));
    }
    case_service::require_case_role(&state.db, &auth.id, &case_id, &[CaseRole::Commander]).await?;
    let (execution, started) = crate::services::ai_execution_service::start_case_execution(
        &state.db,
        &auth,
        "summary_draft",
    )
    .await?;
    let execution_id = execution.execution_id.clone();
    let (sender, receiver) = mpsc::channel(8);
    let _ = sender.try_send(sse_event(
        "started",
        json!({ "execution_id": execution_id, "event_id": started.event_id, "workflow": execution.workflow, "stage": "queued" }),
    ));
    tokio::spawn(async move {
        for stage in ["preparing", "generating"] {
            if let Ok(event) = crate::services::ai_execution_service::advance_execution(
                &state.db,
                &auth,
                &execution.execution_id,
                stage,
            )
            .await
            {
                let _ = sender.send(sse_event("progress", json!(event))).await;
            }
        }
        let event = match crate::services::case_collaboration_service::create_summary_draft(
            &state.db,
            &auth,
            &case_id,
            request,
            &state.ai_gateway,
        )
        .await
        {
            Ok(draft) => {
                let fallback_used = draft.provider_model.is_none();
                let stage = if fallback_used {
                    "fallback"
                } else {
                    "validating"
                };
                if let Ok(event) = crate::services::ai_execution_service::advance_execution(
                    &state.db,
                    &auth,
                    &execution.execution_id,
                    stage,
                )
                .await
                {
                    let _ = sender.send(sse_event("progress", json!(event))).await;
                }
                let _ = crate::services::ai_execution_service::complete_execution(
                    &state.db,
                    &auth,
                    &execution.execution_id,
                    "draft_ready",
                    fallback_used,
                )
                .await;
                sse_event("completed", json!(draft))
            }
            Err(_) => {
                let _ = crate::services::ai_execution_service::fail_execution(
                    &state.db,
                    &auth,
                    &execution.execution_id,
                    "processing_failed",
                )
                .await;
                sse_event(
                    "error",
                    json!({ "message": "AI 摘要未能完成，请重试或改用人工流程。" }),
                )
            }
        };
        let _ = sender.send(event).await;
    });
    Ok(sse_response(receiver))
}

fn sse_response(receiver: mpsc::Receiver<web::Bytes>) -> HttpResponse {
    let events = stream::unfold(
        (receiver, tokio::time::interval(Duration::from_secs(10))),
        |(mut receiver, mut heartbeat)| async move {
            tokio::select! {
                event = receiver.recv() => event.map(|event| (Ok::<_, Error>(event), (receiver, heartbeat))),
                _ = heartbeat.tick() => Some((Ok(web::Bytes::from_static(b": keep-alive\n\n")), (receiver, heartbeat))),
            }
        },
    );
    HttpResponse::Created()
        .insert_header((header::CONTENT_TYPE, "text/event-stream"))
        .insert_header((header::CACHE_CONTROL, "no-cache"))
        .insert_header(("X-Accel-Buffering", "no"))
        .streaming(events)
}

fn sse_event(event: &str, payload: serde_json::Value) -> web::Bytes {
    let payload = serde_json::to_string(&payload)
        .unwrap_or_else(|_| "{\"message\":\"internal service error\"}".to_owned());
    web::Bytes::from(format!("event: {event}\ndata: {payload}\n\n"))
}

async fn get_latest_summary_draft(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::get_latest_summary_draft(
            &state.db, &auth, &case_id,
        )
        .await?,
    ))
}

async fn review_summary_draft(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    path: web::Path<(String, String)>,
    request: web::Json<ReviewSummaryDraftRequest>,
) -> Result<HttpResponse, ApiError> {
    let (case_id, draft_id) = path.into_inner();
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::review_summary_draft(
            &state.db,
            &auth,
            &case_id,
            &draft_id,
            request.into_inner(),
        )
        .await?,
    ))
}

async fn list_summary_draft_versions(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::list_summary_draft_versions(
            &state.db, &auth, &case_id,
        )
        .await?,
    ))
}

async fn list_published_summary_versions_for_volunteer(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    case_id: web::Path<String>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::list_published_summary_versions_for_volunteer(
            &state.db, &auth, &case_id,
        )
        .await?,
    ))
}

async fn diff_summary_draft_versions(
    state: web::Data<AppState>,
    auth: AuthenticatedUser,
    path: web::Path<(String, String, String)>,
) -> Result<HttpResponse, ApiError> {
    let (case_id, from_id, to_id) = path.into_inner();
    Ok(HttpResponse::Ok().json(
        crate::services::case_collaboration_service::diff_summary_draft_versions(
            &state.db, &auth, &case_id, &from_id, &to_id,
        )
        .await?,
    ))
}

async fn update_case_status(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    request: web::Json<UpdateCaseStatusRequest>,
) -> Result<HttpResponse, ApiError> {
    let case =
        case_service::update_case_status(&state.db, &auth, &case_id, request.into_inner()).await?;
    Ok(HttpResponse::Ok().json(case))
}

async fn update_elder_profile(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    request: web::Json<UpdateElderProfileRequest>,
) -> Result<HttpResponse, ApiError> {
    let case = case_service::update_elder_profile(&state.db, &auth, &case_id, request.into_inner())
        .await?;
    Ok(HttpResponse::Ok().json(case))
}

async fn create_clue(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    request: web::Json<CreateClueRequest>,
) -> Result<HttpResponse, ApiError> {
    let clue = case_service::create_clue(&state.db, &auth, &case_id, request.into_inner()).await?;
    Ok(HttpResponse::Created().json(clue))
}

async fn list_clues(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    query: web::Query<crate::models::ClueTimelineQuery>,
) -> Result<HttpResponse, ApiError> {
    let clues = case_service::list_clues(&state.db, &auth, &case_id, query.into_inner()).await?;
    Ok(HttpResponse::Ok().json(clues))
}

async fn create_task(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    request: web::Json<CreateTaskRequest>,
) -> Result<HttpResponse, ApiError> {
    let task = crate::services::task_service::create_task(
        &state.db,
        &auth,
        &case_id,
        request.into_inner(),
    )
    .await?;
    Ok(HttpResponse::Created().json(task))
}

async fn list_tasks(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    query: web::Query<TaskListQuery>,
) -> Result<HttpResponse, ApiError> {
    Ok(HttpResponse::Ok().json(
        crate::services::task_service::list_tasks(&state.db, &auth, &case_id, query.into_inner())
            .await?,
    ))
}

async fn add_case_member(
    auth: AuthenticatedUser,
    state: web::Data<AppState>,
    case_id: web::Path<String>,
    request: web::Json<AddCaseMemberRequest>,
) -> Result<HttpResponse, ApiError> {
    let member =
        case_service::add_case_member(&state.db, &auth, &case_id, request.into_inner()).await?;
    Ok(HttpResponse::Created().json(member))
}
