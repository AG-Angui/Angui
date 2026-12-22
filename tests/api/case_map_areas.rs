use actix_web::{
    http::{StatusCode, header},
    test,
};
use angui::{
    entities::{audit_events, tasks},
    models::{CreateCollaborationSpaceRequest, JoinCollaborationSpaceRequest},
    services::collaboration_space_service,
};
use migration::{Migrator, MigratorTrait};
use sea_orm::{
    ColumnTrait, ConnectionTrait, DbBackend, EntityTrait, PaginatorTrait, QueryFilter, Statement,
};
use serde_json::{Value, json};

use crate::support::{COMMANDER, FAMILY, LEARNER, TestContext, VOLUNTEER, assert_error};

#[actix_web::test]
async fn assigned_search_areas_are_submitted_reviewed_and_archived_with_version_guards() {
    const OTHER_VOLUNTEER: &str = "volunteer2@demo.invalid";
    let context = TestContext::new().await;
    let case_id = context.create_case().await;
    let other_case = context.create_case().await;
    context
        .add_member(&case_id, FAMILY, COMMANDER, "commander")
        .await;
    context
        .add_member(&case_id, COMMANDER, VOLUNTEER, "volunteer")
        .await;
    context
        .add_member(&case_id, COMMANDER, OTHER_VOLUNTEER, "volunteer")
        .await;
    context
        .add_member(&other_case, FAMILY, COMMANDER, "commander")
        .await;
    let commander = context.authenticated(COMMANDER).await;
    let volunteer = context.authenticated(VOLUNTEER).await;
    let other_volunteer = context.authenticated(OTHER_VOLUNTEER).await;
    let commander_token = context.token(COMMANDER).await;
    let volunteer_token = context.token(VOLUNTEER).await;
    let other_volunteer_token = context.token(OTHER_VOLUNTEER).await;
    let family_token = context.token(FAMILY).await;
    let learner_token = context.token(LEARNER).await;
    let app = crate::init_api_app!(&context);
    let map_path = format!("/api/cases/{case_id}/map-areas");
    let task_path = format!("/api/cases/{case_id}/tasks");

    let space = collaboration_space_service::create_space(
        &context.database,
        &commander,
        &case_id,
        CreateCollaborationSpaceRequest {
            name: "Search team".to_owned(),
        },
    )
    .await
    .expect("create collaboration space");
    for user in [&volunteer, &other_volunteer] {
        collaboration_space_service::join_space(
            &context.database,
            user,
            &space.id,
            JoinCollaborationSpaceRequest {
                location_consent: true,
                consent_version: Some("v1".to_owned()),
            },
        )
        .await
        .expect("join collaboration space");
    }

    let clue_id = context.create_clue(&case_id, FAMILY).await;
    let confirmed = test::call_service(
        &app,
        request(
            test::TestRequest::patch(),
            &format!("/api/clues/{clue_id}/review"),
            &commander_token,
        )
        .set_json(json!({"status": "confirmed", "reason": "Location verified"}))
        .to_request(),
    )
    .await;
    assert_eq!(confirmed.status(), StatusCode::OK);
    let historical_polygon = json!({
        "area_type": "search",
        "title": "North block",
        "vertices": [
            {"latitude": 31.80, "longitude": 117.22},
            {"latitude": 31.81, "longitude": 117.22},
            {"latitude": 31.81, "longitude": 117.23}
        ]
    });
    let planned = test::call_service(
        &app,
        request(test::TestRequest::post(), &map_path, &commander_token)
            .set_json(&historical_polygon)
            .to_request(),
    )
    .await;
    assert_eq!(planned.status(), StatusCode::CREATED);
    let planned: Value = test::read_body_json(planned).await;
    assert_eq!(planned["shape"], "polygon");
    assert_eq!(planned["status"], "approved");
    let planned_id = planned["id"].as_str().unwrap();
    let task_form = json!({
        "source_clue_id": clue_id,
        "map_area_id": planned_id,
        "map_area_expected_version": 1,
        "volunteer_user_id": volunteer.id,
        "title": "Check north block",
        "objective": "Check the footpaths",
        "area_text": "North block",
        "due_at": "2099-07-27T12:00:00Z",
        "background": "Verified public north entrance",
        "risk_level": "low",
        "risk_notes": "Public footpaths only",
        "safety_briefing": "Call the lead if access changes",
        "expected_feedback": "Report the actual searched area"
    });
    let task = test::call_service(
        &app,
        request(test::TestRequest::post(), &task_path, &commander_token)
            .set_json(&task_form)
            .to_request(),
    )
    .await;
    assert_eq!(task.status(), StatusCode::CREATED);
    let task: Value = test::read_body_json(task).await;
    let task_id = task["id"].as_str().unwrap();
    let duplicate = test::call_service(
        &app,
        request(test::TestRequest::post(), &task_path, &commander_token)
            .set_json(&task_form)
            .to_request(),
    )
    .await;
    assert_error(duplicate, StatusCode::CONFLICT, "conflict").await;
    assert_eq!(
        tasks::Entity::find()
            .filter(tasks::Column::CaseId.eq(&case_id))
            .count(&context.database)
            .await
            .unwrap(),
        1,
    );
    let foreign_area = test::call_service(
        &app,
        request(
            test::TestRequest::post(),
            &format!("/api/cases/{other_case}/map-areas"),
            &commander_token,
        )
        .set_json(json!({
            "area_type": "risk", "shape": "point", "title": "Foreign area",
            "vertices": [{"latitude": 31.81, "longitude": 117.23}], "task_id": task_id
        }))
        .to_request(),
    )
    .await;
    assert_error(foreign_area, StatusCode::BAD_REQUEST, "validation_error").await;
    let assigned_areas: Value = test::call_and_read_body_json(
        &app,
        request(test::TestRequest::get(), &map_path, &volunteer_token).to_request(),
    )
    .await;
    assert_eq!(assigned_areas[0]["id"], planned_id);
    assert_eq!(assigned_areas[0]["task_id"], task_id);
    assert_eq!(assigned_areas[0]["version"], 2);
    for (index, vertex) in assigned_areas[0]["vertices"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
    {
        assert_eq!(vertex["vertex_order"], index);
    }

    for status in ["accepted", "active"] {
        let updated = test::call_service(
            &app,
            request(
                test::TestRequest::patch(),
                &format!("/api/tasks/{task_id}/status"),
                &volunteer_token,
            )
            .set_json(json!({"status": status}))
            .to_request(),
        )
        .await;
        assert_eq!(updated.status(), StatusCode::OK);
    }
    let before_report =
        collaboration_space_service::get_snapshot(&context.database, &commander, &space.id)
            .await
            .unwrap()
            .version;
    let mut report = json!({
        "area_type": "searched",
        "shape": "circle",
        "radius_meters": 35,
        "title": "Footpath loop",
        "task_id": task_id,
        "vertices": [{"latitude": 31.806, "longitude": 117.227}]
    });
    let unassigned = test::call_service(
        &app,
        request(test::TestRequest::post(), &map_path, &other_volunteer_token)
            .set_json(&report)
            .to_request(),
    )
    .await;
    assert_error(unassigned, StatusCode::FORBIDDEN, "forbidden").await;
    let submitted = test::call_service(
        &app,
        request(test::TestRequest::post(), &map_path, &volunteer_token)
            .set_json(&report)
            .to_request(),
    )
    .await;
    assert_eq!(submitted.status(), StatusCode::CREATED);
    let submitted: Value = test::read_body_json(submitted).await;
    assert_eq!(submitted["status"], "candidate");
    assert_eq!(submitted["radius_meters"], 35.0);
    assert_eq!(submitted["created_by_user_id"], volunteer.id);
    assert!(
        collaboration_space_service::list_events(
            &context.database,
            &other_volunteer,
            &space.id,
            before_report
        )
        .await
        .unwrap()
        .is_empty()
    );
    for user in [&commander, &volunteer] {
        let events = collaboration_space_service::list_events(
            &context.database,
            user,
            &space.id,
            before_report,
        )
        .await
        .unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].event_type, "map.updated");
        assert!(events[0].payload.get("vertices").is_none());
    }

    let searched_id = submitted["id"].as_str().unwrap();
    let searched_path = format!("{map_path}/{searched_id}");
    let review_path = format!("{searched_path}/review");
    let returned = test::call_service(&app, request(
        test::TestRequest::patch(), &review_path, &commander_token,
    ).set_json(json!({"expected_version": 1, "action": "reject", "reason": "Confirm the footpath radius"})).to_request()).await;
    assert_eq!(returned.status(), StatusCode::OK);
    let mine: Value = test::call_and_read_body_json(
        &app,
        request(test::TestRequest::get(), &map_path, &volunteer_token).to_request(),
    )
    .await;
    let returned = mine
        .as_array()
        .unwrap()
        .iter()
        .find(|area| area["id"] == searched_id)
        .unwrap();
    assert_eq!(returned["status"], "rejected");
    assert_eq!(returned["review_reason"], "Confirm the footpath radius");

    report["radius_meters"] = json!(42);
    report["expected_version"] = json!(1);
    let stale = test::call_service(
        &app,
        request(test::TestRequest::patch(), &searched_path, &volunteer_token)
            .set_json(&report)
            .to_request(),
    )
    .await;
    assert_error(stale, StatusCode::CONFLICT, "conflict").await;
    report["expected_version"] = json!(2);
    let updated = test::call_service(
        &app,
        request(test::TestRequest::patch(), &searched_path, &volunteer_token)
            .set_json(&report)
            .to_request(),
    )
    .await;
    assert_eq!(updated.status(), StatusCode::OK);
    let updated: Value = test::read_body_json(updated).await;
    assert_eq!(updated["status"], "candidate");
    assert!(updated["review_reason"].is_null());
    assert_eq!(updated["radius_meters"], 42.0);

    let approve_request = || {
        request(test::TestRequest::patch(), &review_path, &commander_token)
            .set_json(
                json!({"expected_version": 3, "action": "approve", "reason": "Coverage verified"}),
            )
            .to_request()
    };
    let (first, second) = tokio::join!(
        test::call_service(&app, approve_request()),
        test::call_service(&app, approve_request()),
    );
    let (approved, conflict) = if first.status() == StatusCode::OK {
        (first, second)
    } else {
        (second, first)
    };
    assert_eq!(approved.status(), StatusCode::OK);
    assert_error(conflict, StatusCode::CONFLICT, "conflict").await;
    let approved: Value = test::read_body_json(approved).await;
    assert_eq!(approved["status"], "approved");
    assert_eq!(approved["version"], 4);

    let archived = test::call_service(
        &app,
        request(test::TestRequest::patch(), &review_path, &commander_token)
            .set_json(
                json!({"expected_version": 4, "action": "archive", "reason": "Coverage retained"}),
            )
            .to_request(),
    )
    .await;
    assert_eq!(archived.status(), StatusCode::OK);
    let archived: Value = test::read_body_json(archived).await;
    assert_eq!(archived["status"], "archived");
    assert_eq!(archived["version"], 5);
    let map_view = format!("/api/cases/{case_id}/map-view");
    let operational: Value = test::call_and_read_body_json(
        &app,
        request(test::TestRequest::get(), &map_view, &commander_token).to_request(),
    )
    .await;
    assert!(
        !operational["areas"]
            .as_array()
            .unwrap()
            .iter()
            .any(|area| area["id"] == searched_id)
    );
    let history: Value = test::call_and_read_body_json(
        &app,
        request(test::TestRequest::get(), &map_path, &commander_token).to_request(),
    )
    .await;
    assert!(
        history
            .as_array()
            .unwrap()
            .iter()
            .any(|area| area["id"] == searched_id && area["status"] == "archived")
    );
    for token in [&family_token, &other_volunteer_token] {
        let hidden: Value = test::call_and_read_body_json(
            &app,
            request(test::TestRequest::get(), &map_path, token).to_request(),
        )
        .await;
        assert_eq!(hidden, json!([]));
    }
    let outsider = test::call_service(
        &app,
        request(test::TestRequest::get(), &map_path, &learner_token).to_request(),
    )
    .await;
    assert_error(outsider, StatusCode::NOT_FOUND, "not_found").await;
    let audit_count = audit_events::Entity::find()
        .filter(audit_events::Column::EntityId.eq(searched_id))
        .count(&context.database)
        .await
        .unwrap();
    assert_eq!(audit_count, 5);
}

#[actix_web::test]
async fn map_shapes_enforce_vertex_count_and_circle_radius() {
    let context = TestContext::new().await;
    let case_id = context.create_case().await;
    context
        .add_member(&case_id, FAMILY, COMMANDER, "commander")
        .await;
    let token = context.token(COMMANDER).await;
    let commander = context.authenticated(COMMANDER).await;
    let app = crate::init_api_app!(&context);
    let path = format!("/api/cases/{case_id}/map-areas");
    Migrator::down(&context.database, Some(1)).await.unwrap();
    context.database.execute_raw(Statement::from_sql_and_values(
        DbBackend::Sqlite,
        "INSERT INTO case_map_areas (id, case_id, area_type, status, title, version, created_by_user_id, created_at, updated_at) VALUES ('historical', ?, 'search', 'approved', 'Historical search', 3, ?, '2026-07-27T00:00:00Z', '2026-07-27T00:00:00Z')",
        [case_id.clone().into(), commander.id.into()],
    )).await.unwrap();
    context.database.execute_unprepared(
        "INSERT INTO case_map_area_vertices (area_id, vertex_order, latitude, longitude) VALUES ('historical', 0, 31.80, 117.22), ('historical', 1, 31.81, 117.22), ('historical', 2, 31.81, 117.23)",
    ).await.unwrap();
    Migrator::up(&context.database, Some(1)).await.unwrap();
    let migrated: Value = test::call_and_read_body_json(
        &app,
        request(test::TestRequest::get(), &path, &token).to_request(),
    )
    .await;
    assert_eq!(migrated[0]["shape"], "polygon");
    assert!(migrated[0]["radius_meters"].is_null());
    assert_eq!(migrated[0]["version"], 3);
    assert_eq!(migrated[0]["vertices"].as_array().unwrap().len(), 3);
    let a = json!({"latitude": 31.80, "longitude": 117.22});
    let b = json!({"latitude": 31.81, "longitude": 117.23});
    let invalid = json!({"latitude": 100, "longitude": 117.22});
    let point = json!([&a]);
    let line = json!([&a, &b]);
    let cases = [
        ("point", &point, Value::Null, StatusCode::CREATED),
        ("polyline", &line, Value::Null, StatusCode::CREATED),
        ("point", &line, Value::Null, StatusCode::BAD_REQUEST),
        ("polyline", &point, Value::Null, StatusCode::BAD_REQUEST),
        ("polygon", &line, Value::Null, StatusCode::BAD_REQUEST),
        ("circle", &point, Value::Null, StatusCode::BAD_REQUEST),
        ("circle", &point, json!(0), StatusCode::BAD_REQUEST),
        ("circle", &point, json!(-1), StatusCode::BAD_REQUEST),
        ("circle", &line, json!(10), StatusCode::BAD_REQUEST),
        ("point", &point, json!(10), StatusCode::BAD_REQUEST),
        (
            "point",
            &json!([invalid]),
            Value::Null,
            StatusCode::BAD_REQUEST,
        ),
    ];
    for (shape, vertices, radius, expected) in cases {
        let result = test::call_service(
            &app,
            request(test::TestRequest::post(), &path, &token)
                .set_json(json!({
                    "area_type": "risk", "title": "Boundary", "shape": shape,
                    "radius_meters": radius, "vertices": vertices,
                }))
                .to_request(),
        )
        .await;
        assert_eq!(
            result.status(),
            expected,
            "shape: {shape}, vertices: {vertices}"
        );
    }
    assert!(Migrator::down(&context.database, Some(1)).await.is_err());
}

fn request(builder: test::TestRequest, path: &str, token: &str) -> test::TestRequest {
    builder
        .uri(path)
        .insert_header((header::AUTHORIZATION, format!("Bearer {token}")))
}
