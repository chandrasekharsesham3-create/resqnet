from flask import Flask, request, jsonify, send_from_directory, render_template, redirect, url_for, session
from flask_cors import CORS
import sqlite3
from datetime import datetime, timedelta
import os
import socket
import uuid
from functools import wraps


# =========================================================
# RESQNET
# COMPLETE FLASK BACKEND
#
# STEP 6 + STEP 7 + STEP 8
# FLASK BACKEND + DATABASE + RISK ENGINE
#
# STEP 9
# RESOLVED INCIDENTS ARE HIDDEN AFTER 24 HOURS AND PURGED AFTER ONE MONTH
#
# STEP 10
# OFFLINE STORAGE + AUTO RECONNECT + AUTO SYNC
#
# STEP 11
# PWA / SERVICE WORKER / MULTI-DEVICE SUPPORT
#
# RESPOND + RESOLVE BUTTON SUPPORT
# =========================================================


app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("RESQNET_SECRET_KEY", "resqnet-development-session-key-change-in-production")

CORS(app)


# =========================================================
# PROJECT PATHS
# =========================================================

# Always resolve the database next to this application file.  A relative
# SQLite path depends on Flask's launch directory and can silently create a
# second, empty resqnet.db elsewhere.
BASE_DIR = os.path.dirname(
    os.path.abspath(__file__)
)
DATABASE = os.path.join(BASE_DIR, "resqnet.db")
RESCUER_USERNAME = os.environ.get("RESQNET_RESCUER_USERNAME", "rescuer")
RESCUER_PASSWORD = os.environ.get("RESQNET_RESCUER_PASSWORD", "resqnet2026")


def rescuer_required(api=False):
    """Protect operational screens and APIs with a server-side role check."""
    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if session.get("role") != "RESCUER":
                if api:
                    return jsonify({"success": False, "message": "Rescuer authorization is required."}), 401
                return redirect(url_for("rescuer_login"))
            return view(*args, **kwargs)
        return wrapped
    return decorator


# =========================================================
# DATABASE CONNECTION
# =========================================================

def get_db():

    connection = sqlite3.connect(
        DATABASE,
        timeout=10
    )

    connection.row_factory = sqlite3.Row

    return connection


# =========================================================
# STEP 8 — RISK / AI ENGINE
# =========================================================

def calculate_risk(incident):

    score = 0

    emergency_type = str(
        incident.get("type", "")
    ).lower().strip()

    try:

        people = int(
            incident.get(
                "people",
                0
            )
        )

    except (ValueError, TypeError):

        people = 0

    trapped = str(
        incident.get(
            "trapped",
            ""
        )
    ).lower().strip()

    description = str(
        incident.get(
            "description",
            ""
        )
    ).lower().strip()


    # =====================================================
    # 1. EMERGENCY TYPE
    # =====================================================

    emergency_scores = {

        "earthquake": 30,
        "flood": 25,
        "fire": 30,
        "landslide": 30,
        "cyclone": 25,
        "building collapse": 35,
        "medical": 20,
        "accident": 20,
        "other": 10

    }

    score += emergency_scores.get(
        emergency_type,
        10
    )


    # =====================================================
    # 2. NUMBER OF PEOPLE
    # =====================================================

    if people >= 20:

        score += 30

    elif people >= 10:

        score += 25

    elif people >= 5:

        score += 20

    elif people >= 2:

        score += 10

    elif people == 1:

        score += 5


    # =====================================================
    # 3. TRAPPED
    # =====================================================

    if trapped == "yes":

        score += 25


    # =====================================================
    # 4. CRITICAL KEYWORDS
    # =====================================================

    critical_words = [

        "trapped",
        "collapse",
        "collapsed",
        "unconscious",
        "drowning",
        "critical",
        "severe",
        "death",
        "dead",
        "burn",
        "burning"

    ]

    for word in critical_words:

        if word in description:

            score += 5


    # =====================================================
    # 5. HIGH-SEVERITY KEYWORDS
    # =====================================================

    high_words = [

        "danger",
        "dangerous",
        "flooded",
        "smoke",
        "bleeding",
        "stranded",
        "blocked",
        "injured",
        "injury",
        "emergency"

    ]

    for word in high_words:

        if word in description:

            score += 3


    # =====================================================
    # LIMIT
    # =====================================================

    score = min(
        score,
        100
    )


    # =====================================================
    # RISK LEVEL
    # =====================================================

    if score >= 75:

        risk_level = "CRITICAL"

    elif score >= 50:

        risk_level = "HIGH"

    elif score >= 25:

        risk_level = "MEDIUM"

    else:

        risk_level = "LOW"


    return {

        "risk_score": score,

        "risk_level": risk_level

    }


# =========================================================
# DATABASE INITIALIZATION
# =========================================================

def initialize_database():

    connection = get_db()

    cursor = connection.cursor()


    # =====================================================
    # INCIDENT TABLE
    # =====================================================

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS incidents (

            id TEXT PRIMARY KEY,

            type TEXT NOT NULL,

            people INTEGER NOT NULL,

            trapped TEXT,

            description TEXT,

            status TEXT NOT NULL,

            latitude REAL,

            longitude REAL,

            accuracy REAL,

            risk_score INTEGER DEFAULT 0,

            risk_level TEXT DEFAULT 'LOW',

            created_at TEXT NOT NULL,

            resolved_at TEXT

        )
    """)


    # =====================================================
    # CHECK OLD DATABASE COLUMNS
    # =====================================================

    cursor.execute(
        "PRAGMA table_info(incidents)"
    )

    columns = [

        row["name"]

        for row in cursor.fetchall()

    ]


    if "risk_score" not in columns:

        cursor.execute("""
            ALTER TABLE incidents
            ADD COLUMN risk_score INTEGER DEFAULT 0
        """)


    if "risk_level" not in columns:

        cursor.execute("""
            ALTER TABLE incidents
            ADD COLUMN risk_level TEXT DEFAULT 'LOW'
        """)


    if "resolved_at" not in columns:

        cursor.execute("""
            ALTER TABLE incidents
            ADD COLUMN resolved_at TEXT
        """)


    if "patient_name" not in columns:

        cursor.execute("""
            ALTER TABLE incidents
            ADD COLUMN patient_name TEXT DEFAULT ''
        """)


    if "medical_need" not in columns:

        cursor.execute("""
            ALTER TABLE incidents
            ADD COLUMN medical_need TEXT DEFAULT ''
        """)


    # =====================================================
    # STEP 10 — OFFLINE INCIDENT TABLE
    # =====================================================

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS offline_incidents (

            id TEXT PRIMARY KEY,

            type TEXT NOT NULL,

            people INTEGER NOT NULL,

            trapped TEXT,

            description TEXT,

            status TEXT NOT NULL,

            latitude REAL,

            longitude REAL,

            accuracy REAL,

            risk_score INTEGER DEFAULT 0,

            risk_level TEXT DEFAULT 'LOW',

            created_at TEXT NOT NULL,

            sync_status TEXT DEFAULT 'PENDING',

            synced_at TEXT

        )
    """)

    # Persistent rescue-team deployments.  It is intentionally separate from
    # incidents so existing incident data and lifecycle logic remain intact.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS rescue_deployments (
            id TEXT PRIMARY KEY,
            incident_id TEXT NOT NULL,
            team_name TEXT NOT NULL,
            notes TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'deployed',
            deployed_at TEXT NOT NULL,
            FOREIGN KEY (incident_id) REFERENCES incidents(id)
        )
    """)


    connection.commit()

    connection.close()


# =========================================================
# PURGE RESOLVED INCIDENT HISTORY AFTER ONE MONTH
# =========================================================

def remove_expired_resolved_incidents():
    """Remove resolved incidents older than one month."""
    try:
        connection = get_db()
        cursor = connection.cursor()
        cutoff_time = (datetime.now() - timedelta(days=30)).isoformat()
        cursor.execute("""
            DELETE FROM incidents
            WHERE status = 'resolved'
            AND resolved_at IS NOT NULL
            AND resolved_at < ?
        """, (cutoff_time,))
        connection.commit()
        connection.close()
    except Exception as e:
        print("RESQNET: Error purging expired incidents:", e)


# =========================================================
# STEP 10 — SAVE OFFLINE INCIDENT
# =========================================================

def save_incident_offline(data):

    connection = get_db()

    cursor = connection.cursor()


    incident_id = data.get(

        "id",

        "OFFLINE-" +
        str(
            int(
                datetime.now().timestamp()
                * 1000
            )
        )

    )


    incident_type = data.get(
        "type",
        "other"
    )


    try:

        people = int(
            data.get(
                "people",
                1
            )
        )

    except (ValueError, TypeError):

        people = 1


    trapped = data.get(
        "trapped"
    )


    description = data.get(
        "description",
        ""
    )


    status = data.get(
        "status",
        "active"
    )


    location = data.get(
        "location"
    )


    latitude = None
    longitude = None
    accuracy = None


    if location:

        latitude = location.get(
            "latitude"
        )

        longitude = location.get(
            "longitude"
        )

        accuracy = location.get(
            "accuracy"
        )


    created_at = data.get(

        "createdAt",

        datetime.now().isoformat()

    )


    # =====================================================
    # CALCULATE RISK OFFLINE
    # =====================================================

    risk_result = calculate_risk({

        "type":
            incident_type,

        "people":
            people,

        "trapped":
            trapped,

        "description":
            description

    })


    risk_score = risk_result["risk_score"]

    risk_level = risk_result["risk_level"]


    # =====================================================
    # SAVE
    # =====================================================

    try:

        cursor.execute("""
            INSERT INTO offline_incidents
            (
                id,
                type,
                people,
                trapped,
                description,
                status,
                latitude,
                longitude,
                accuracy,
                risk_score,
                risk_level,
                created_at,
                sync_status,
                synced_at
            )

            VALUES
            (
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?
            )
        """, (

            incident_id,
            incident_type,
            people,
            trapped,
            description,
            status,
            latitude,
            longitude,
            accuracy,
            risk_score,
            risk_level,
            created_at,
            "PENDING",
            None

        ))


        connection.commit()


    except sqlite3.IntegrityError:

        connection.close()

        return {

            "success": False,

            "message":
                "Offline incident already exists",

            "incident_id":
                incident_id

        }


    connection.close()


    print("\n=================================")

    print(
        "RESQNET: INCIDENT SAVED OFFLINE"
    )

    print(
        "ID:",
        incident_id
    )

    print(
        "Risk Score:",
        risk_score
    )

    print(
        "Risk Level:",
        risk_level
    )

    print(
        "Sync Status:",
        "PENDING"
    )

    print(
        "=================================\n"
    )


    return {

        "success": True,

        "message":
            "Incident stored offline successfully",

        "incident_id":
            incident_id,

        "risk_score":
            risk_score,

        "risk_level":
            risk_level,

        "sync_status":
            "PENDING"

    }


# =========================================================
# OFFLINE INCIDENT — CREATE
# =========================================================

@app.route(
    "/api/offline/incidents",
    methods=["POST"]
)
def create_offline_incident():

    data = request.get_json()


    if not data:

        return jsonify({

            "success": False,

            "message":
                "No offline emergency data received"

        }), 400


    result = save_incident_offline(
        data
    )


    if not result["success"]:

        return jsonify(
            result
        ), 409


    return jsonify(
        result
    ), 201


# =========================================================
# OFFLINE INCIDENT — GET ALL
# =========================================================

@app.route(
    "/api/offline/incidents",
    methods=["GET"]
)
@rescuer_required(api=True)
def get_offline_incidents():

    connection = get_db()

    cursor = connection.cursor()


    cursor.execute("""
        SELECT *
        FROM offline_incidents
        ORDER BY created_at DESC
    """)


    rows = cursor.fetchall()

    connection.close()


    incidents = []


    for row in rows:

        incidents.append({

            "id":
                row["id"],

            "type":
                row["type"],

            "people":
                row["people"],

            "trapped":
                row["trapped"],

            "description":
                row["description"],

            "status":
                row["status"],

            "risk_score":
                row["risk_score"],

            "risk_level":
                row["risk_level"],

            "location": {

                "latitude":
                    row["latitude"],

                "longitude":
                    row["longitude"],

                "accuracy":
                    row["accuracy"]

            },

            "createdAt":
                row["created_at"],

            "sync_status":
                row["sync_status"],

            "syncedAt":
                row["synced_at"]

        })


    return jsonify({

        "success": True,

        "count":
            len(incidents),

        "incidents":
            incidents

    })


# =========================================================
# OFFLINE INCIDENT — GET PENDING
# =========================================================

@app.route(
    "/api/offline/pending",
    methods=["GET"]
)
@rescuer_required(api=True)
def get_pending_offline_incidents():

    connection = get_db()

    cursor = connection.cursor()


    cursor.execute("""
        SELECT *
        FROM offline_incidents
        WHERE sync_status = 'PENDING'
        ORDER BY created_at ASC
    """)


    rows = cursor.fetchall()

    connection.close()


    incidents = []


    for row in rows:

        incidents.append({

            "id":
                row["id"],

            "type":
                row["type"],

            "people":
                row["people"],

            "trapped":
                row["trapped"],

            "description":
                row["description"],

            "status":
                row["status"],

            "risk_score":
                row["risk_score"],

            "risk_level":
                row["risk_level"],

            "location": {

                "latitude":
                    row["latitude"],

                "longitude":
                    row["longitude"],

                "accuracy":
                    row["accuracy"]

            },

            "createdAt":
                row["created_at"],

            "sync_status":
                row["sync_status"]

        })


    return jsonify({

        "success": True,

        "count":
            len(incidents),

        "pending_incidents":
            incidents

    })


# =========================================================
# CONNECTION STATUS
# =========================================================

@app.route(
    "/api/connection-status",
    methods=["GET"]
)
def connection_status():

    try:

        connection = get_db()

        cursor = connection.cursor()


        cursor.execute("""
            SELECT COUNT(*) AS count
            FROM offline_incidents
            WHERE sync_status = 'PENDING'
        """)


        row = cursor.fetchone()

        pending_count = row["count"]


        connection.close()


        return jsonify({

            "success": True,

            "status":
                "online",

            "backend":
                "connected",

            "pending_offline_incidents":
                pending_count,

            "auto_reconnect":
                True

        })


    except Exception as error:

        print(
            "RESQNET: Connection check failed:",
            error
        )


        return jsonify({

            "success": False,

            "status":
                "offline",

            "backend":
                "disconnected",

            "auto_reconnect":
                True

        }), 503


# =========================================================
# SYNCHRONIZE OFFLINE INCIDENT
# =========================================================

@app.route(
    "/api/offline/sync/<incident_id>",
    methods=["POST"]
)
def sync_offline_incident(incident_id):

    connection = get_db()

    cursor = connection.cursor()


    cursor.execute("""
        SELECT *
        FROM offline_incidents
        WHERE id = ?
        AND sync_status = 'PENDING'
    """, (
        incident_id,
    ))


    row = cursor.fetchone()


    if not row:

        connection.close()

        return jsonify({

            "success": False,

            "message":
                "Pending offline incident not found"

        }), 404


    # =====================================================
    # CHECK EXISTING ONLINE INCIDENT
    # =====================================================

    cursor.execute("""
        SELECT id
        FROM incidents
        WHERE id = ?
    """, (
        incident_id,
    ))


    existing_incident = cursor.fetchone()


    if not existing_incident:

        try:

            cursor.execute("""
                INSERT INTO incidents
                (
                    id,
                    type,
                    people,
                    trapped,
                    description,
                    status,
                    latitude,
                    longitude,
                    accuracy,
                    risk_score,
                    risk_level,
                    created_at,
                    resolved_at
                )

                VALUES
                (
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?,
                    ?
                )
            """, (

                row["id"],
                row["type"],
                row["people"],
                row["trapped"],
                row["description"],
                row["status"],
                row["latitude"],
                row["longitude"],
                row["accuracy"],
                row["risk_score"],
                row["risk_level"],
                row["created_at"],
                None

            ))


        except sqlite3.IntegrityError:

            connection.close()

            return jsonify({

                "success": False,

                "message":
                    "Unable to synchronize incident"

            }), 500


    # =====================================================
    # MARK SYNCED
    # =====================================================

    synced_at = datetime.now().isoformat()


    cursor.execute("""
        UPDATE offline_incidents

        SET
            sync_status = ?,
            synced_at = ?

        WHERE id = ?
    """, (

        "SYNCED",
        synced_at,
        incident_id

    ))


    connection.commit()

    connection.close()


    print("\n=================================")

    print(
        "RESQNET: OFFLINE INCIDENT SYNCED"
    )

    print(
        "ID:",
        incident_id
    )

    print(
        "Sync Status:",
        "SYNCED"
    )

    print(
        "=================================\n"
    )


    return jsonify({

        "success":
            True,

        "message":
            "Offline incident synchronized successfully",

        "id":
            incident_id,

        "sync_status":
            "SYNCED",

        "syncedAt":
            synced_at

    })


# =========================================================
# STEP 9 — PURGE RESOLVED INCIDENT HISTORY AFTER ONE MONTH
# =========================================================

def remove_expired_resolved_incidents():

    connection = get_db()

    cursor = connection.cursor()


    current_time = datetime.now()


    cursor.execute("""
        SELECT id, resolved_at
        FROM incidents
        WHERE status = 'resolved'
        AND resolved_at IS NOT NULL
    """)


    rows = cursor.fetchall()


    for row in rows:

        incident_id = row["id"]

        resolved_at_string = row["resolved_at"]


        try:

            resolved_time = datetime.fromisoformat(
                resolved_at_string
            )


            time_difference = (
                current_time -
                resolved_time
            )


            if time_difference >= timedelta(days=30):

                cursor.execute("""
                    DELETE FROM incidents
                    WHERE id = ?
                """, (
                    incident_id,
                ))


                print(
                    "RESQNET: Removed expired resolved incident:",
                    incident_id
                )


        except (
            ValueError,
            TypeError
        ):

            print(
                "RESQNET: Invalid resolved time:",
                incident_id
            )


    connection.commit()

    connection.close()


# =========================================================
# FRONTEND HOME & PAGES
# =========================================================

@app.route("/")
@app.route("/index.html")
def home():
    return render_template("home.html", role="USER")


@app.route("/user/help")
def user_help():
    return render_template("user_help.html", role="USER")


@app.route("/survival-map")
def survival_map():
    return render_template("survival_map.html", role=session.get("role", "USER"))


@app.route("/how-it-works")
def how_it_works():
    return render_template("how_it_works.html", role=session.get("role", "USER"))


@app.route("/rescuer/login", methods=["GET", "POST"])
def rescuer_login():
    error = None
    if request.method == "POST":
        username = (request.form.get("username") or "").strip()
        password = request.form.get("password") or ""
        if username == RESCUER_USERNAME and password == RESCUER_PASSWORD:
            session.clear()
            session["role"] = "RESCUER"
            session["rescuer_name"] = username
            return redirect(url_for("rescuer_home"))
        error = "Invalid rescuer credentials."
    return render_template("rescuer/login.html", role="USER", error=error)


@app.route("/rescuer")
@rescuer_required()
def rescuer_home():
    return render_template("rescuer/home.html", role="RESCUER")


@app.route("/rescuer/tactical-map")
@rescuer_required()
def rescuer_tactical_map():
    return render_template("rescuer/tactical_map.html", role="RESCUER")


@app.route("/rescuer/rescue-board")
@rescuer_required()
def rescuer_rescue_board():
    return render_template("rescuer/rescue_board.html", role="RESCUER")


@app.route("/rescuer/statistics")
@rescuer_required()
def rescuer_statistics():
    return render_template("rescuer/statistics.html", role="RESCUER")

@app.route("/front page.html")
@app.route("/front-page.html")
@app.route("/front_page.html")
def serve_front_page():
    # The legacy single-page dashboard exposed rescuer operations publicly.
    # Keep its URLs functional while directing users to the new public home.
    return redirect(url_for("home"))


# =========================================================
# FRONTEND FILES
# =========================================================

@app.route("/style.css")
def serve_css():

    return send_from_directory(
        BASE_DIR,
        "style.css"
    )


@app.route("/script.js")
def serve_javascript():

    return send_from_directory(
        BASE_DIR,
        "script.js"
    )


# =========================================================
# SERVICE WORKER
# =========================================================

@app.route("/service-worker.js")
def serve_service_worker():

    return send_from_directory(
        BASE_DIR,
        "service-worker.js",
        mimetype="application/javascript"
    )


# =========================================================
# MANIFEST
# =========================================================

@app.route("/manifest.json")
def serve_manifest():

    return send_from_directory(
        BASE_DIR,
        "manifest.json"
    )


# =========================================================
# HEALTH CHECK
# =========================================================

@app.route(
    "/api/health",
    methods=["GET"]
)
def health():

    return jsonify({

        "status":
            "online",

        "service":
            "RESQNET Backend",

        "risk_engine":
            "active"

    })


# =========================================================
# CREATE EMERGENCY
# =========================================================

@app.route(
    "/api/incidents",
    methods=["POST"]
)
def create_incident():

    data = request.get_json()


    if not data:

        return jsonify({

            "success":
                False,

            "message":
                "No emergency data received"

        }), 400


    incident_id = data.get(

        "id",

        "REQ-" +
        str(
            int(
                datetime.now().timestamp()
                * 1000
            )
        )

    )


    incident_type = data.get(
        "type"
    )


    if not incident_type:

        return jsonify({

            "success":
                False,

            "message":
                "Emergency type is required"

        }), 400


    try:

        people = int(
            data.get(
                "people",
                1
            )
        )

    except (
        ValueError,
        TypeError
    ):

        return jsonify({

            "success":
                False,

            "message":
                "People must be a number"

        }), 400


    if people < 1:

        return jsonify({

            "success":
                False,

            "message":
                "At least one person must be affected"

        }), 400


    trapped = data.get(
        "trapped"
    )


    description = data.get(
        "description",
        ""
    )


    status = data.get(
        "status",
        "active"
    )


    # Prevent invalid status during creation

    if status not in [
        "active",
        "responding",
        "resolved"
    ]:

        status = "active"


    location = data.get(
        "location"
    )


    latitude = None

    longitude = None

    accuracy = None


    if location:

        latitude = location.get(
            "latitude"
        )

        longitude = location.get(
            "longitude"
        )

        accuracy = location.get(
            "accuracy"
        )


    created_at = data.get(

        "createdAt",

        datetime.now().isoformat()

    )


    patient_name = data.get(
        "patient_name",
        ""
    )

    medical_need = data.get(
        "medical_need",
        ""
    )

    resolved_at = None


    if status == "resolved":

        resolved_at = datetime.now().isoformat()


    # =====================================================
    # RISK
    # =====================================================

    risk_result = calculate_risk({

        "type":
            incident_type,

        "people":
            people,

        "trapped":
            trapped,

        "description":
            description

    })


    risk_score = risk_result["risk_score"]

    risk_level = risk_result["risk_level"]


    # =====================================================
    # DATABASE
    # =====================================================

    connection = get_db()

    cursor = connection.cursor()


    try:

        cursor.execute("""
            INSERT INTO incidents
            (
                id,
                type,
                patient_name,
                medical_need,
                people,
                trapped,
                description,
                status,
                latitude,
                longitude,
                accuracy,
                risk_score,
                risk_level,
                created_at,
                resolved_at
            )

            VALUES
            (
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?,
                ?
            )
        """, (

            incident_id,
            incident_type,
            patient_name,
            medical_need,
            people,
            trapped,
            description,
            status,
            latitude,
            longitude,
            accuracy,
            risk_score,
            risk_level,
            created_at,
            resolved_at

        ))


        connection.commit()


    except sqlite3.IntegrityError:
        cursor.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,))
        existing = cursor.fetchone()
        connection.close()
        return jsonify({
            "success": True,
            "message": "Incident already registered in database",
            "already_exists": True,
            "incident": {
                "id": incident_id,
                "type": incident_type,
                "status": existing["status"] if existing else status
            }
        }), 200


    connection.close()


    print("\n=================================")

    print(
        "NEW RESQNET EMERGENCY"
    )

    print(
        "ID:",
        incident_id
    )

    print(
        "Type:",
        incident_type
    )

    print(
        "People:",
        people
    )

    print(
        "Risk Score:",
        risk_score
    )

    print(
        "Risk Level:",
        risk_level
    )

    print(
        "Status:",
        status
    )

    print(
        "=================================\n"
    )


    return jsonify({

        "success":
            True,

        "message":
            "Emergency stored successfully",

        "incident": {

            "id":
                incident_id,

            "type":
                incident_type,

            "people":
                people,

            "trapped":
                trapped,

            "description":
                description,

            "status":
                status,

            "risk_score":
                risk_score,

            "risk_level":
                risk_level,

            "location": {

                "latitude":
                    latitude,

                "longitude":
                    longitude,

                "accuracy":
                    accuracy

            },

            "createdAt":
                created_at,

            "resolvedAt":
                resolved_at

        }

    }), 201


# =========================================================
# GET DASHBOARD STATISTICS (TRUE SOURCE OF TRUTH)
# =========================================================

@app.route("/api/statistics", methods=["GET"])
@rescuer_required(api=True)
def get_statistics():
    remove_expired_resolved_incidents()
    connection = get_db()
    cursor = connection.cursor()

    # Active / Pending / Needing Help / Responding
    cursor.execute("""
        SELECT 
            COALESCE(SUM(people), 0) AS people_needing_help,
            COUNT(*) AS active_emergencies
        FROM incidents
        WHERE LOWER(status) IN ('active', 'pending', 'needs_help', 'responding')
    """)
    active_row = cursor.fetchone()
    people_needing = int(active_row["people_needing_help"]) if active_row and active_row["people_needing_help"] else 0
    active_count = int(active_row["active_emergencies"]) if active_row and active_row["active_emergencies"] else 0

    # Resolved / Rescued Lives (all resolved records currently in database)
    cursor.execute("""
        SELECT 
            COALESCE(SUM(people), 0) AS people_helped,
            COUNT(*) AS rescued_lives
        FROM incidents
        WHERE LOWER(status) = 'resolved'
    """)
    resolved_row = cursor.fetchone()
    helped_count = int(resolved_row["people_helped"]) if resolved_row and resolved_row["people_helped"] else 0
    rescued_count = int(resolved_row["rescued_lives"]) if resolved_row and resolved_row["rescued_lives"] else 0

    # Severity breakdown for the rescuer overview/statistics pages.
    cursor.execute("""
        SELECT
            COUNT(*) AS total_emergencies,
            COALESCE(SUM(CASE WHEN LOWER(status) = 'resolved' THEN 1 ELSE 0 END), 0) AS resolved_emergencies,
            COALESCE(SUM(CASE WHEN LOWER(status) != 'resolved' AND UPPER(risk_level) = 'CRITICAL' THEN 1 ELSE 0 END), 0) AS critical_count,
            COALESCE(SUM(CASE WHEN LOWER(status) != 'resolved' AND UPPER(risk_level) = 'HIGH' THEN 1 ELSE 0 END), 0) AS high_risk,
            COALESCE(SUM(CASE WHEN LOWER(status) != 'resolved' AND UPPER(risk_level) = 'MEDIUM' THEN 1 ELSE 0 END), 0) AS medium_risk,
            COALESCE(SUM(CASE WHEN LOWER(status) != 'resolved' AND UPPER(risk_level) IN ('LOW', 'NORMAL') THEN 1 ELSE 0 END), 0) AS low_normal
        FROM incidents
    """)
    crit_row = cursor.fetchone()
    critical_count = int(crit_row["critical_count"]) if crit_row and crit_row["critical_count"] else 0

    # Active deployed teams
    cursor.execute("""
        SELECT COUNT(*) AS team_count
        FROM incidents
        WHERE LOWER(status) = 'responding'
    """)
    team_row = cursor.fetchone()
    team_count = int(team_row["team_count"]) if team_row and team_row["team_count"] else 0

    connection.close()

    return jsonify({
        "success": True,
        "people_needing_help": people_needing,
        "people_helped": helped_count,
        "rescued_lives": rescued_count,
        "active_emergencies": active_count,
        "critical_cases": critical_count,
        "active_teams": team_count,
        "total_emergencies": int(crit_row["total_emergencies"] or 0),
        "resolved_emergencies": int(crit_row["resolved_emergencies"] or 0),
        "high_risk": int(crit_row["high_risk"] or 0),
        "medium_risk": int(crit_row["medium_risk"] or 0),
        "low_normal": int(crit_row["low_normal"] or 0)
    }), 200


# =========================================================
# GET INCIDENTS
# =========================================================

@app.route("/api/incidents", methods=["GET"])
@rescuer_required(api=True)
def get_incidents():
    remove_expired_resolved_incidents()

    status_filter = request.args.get("status")
    include_all = request.args.get("all", "false").lower() == "true"

    connection = get_db()
    cursor = connection.cursor()

    if status_filter and status_filter.lower() != "all":
        if status_filter.lower() == "resolved":
            cursor.execute("SELECT * FROM incidents WHERE status = 'resolved' ORDER BY created_at DESC")
        else:
            cursor.execute("SELECT * FROM incidents WHERE status = ? ORDER BY created_at DESC", (status_filter,))
    elif include_all or (status_filter and status_filter.lower() == "all"):
        cursor.execute("SELECT * FROM incidents ORDER BY created_at DESC")
    else:
        # By default return emergencies that currently need help (active or responding)
        cursor.execute("""
            SELECT * FROM incidents 
            WHERE status IN ('active', 'pending', 'needs_help', 'responding') 
            ORDER BY created_at DESC
        """)

    rows = cursor.fetchall()
    connection.close()

    incidents = []
    for row in rows:
        incidents.append({
            "id": row["id"],
            "type": row["type"],
            "patient_name": row["patient_name"] if "patient_name" in row.keys() and row["patient_name"] else ("Patient #" + str(row["id"])[-4:]),
            "medical_need": row["medical_need"] if "medical_need" in row.keys() and row["medical_need"] else "General Rescue Evacuation",
            "people": row["people"],
            "trapped": row["trapped"],
            "description": row["description"],
            "status": row["status"],
            "risk_score": row["risk_score"],
            "risk_level": row["risk_level"],
            "location": {
                "latitude": row["latitude"],
                "longitude": row["longitude"],
                "accuracy": row["accuracy"]
            },
            "createdAt": row["created_at"],
            "resolvedAt": row["resolved_at"]
        })

    return jsonify({
        "success": True,
        "count": len(incidents),
        "incidents": incidents
    }), 200


# =========================================================
# UPDATE INCIDENT STATUS
# =========================================================

@app.route("/api/incidents/<incident_id>", methods=["PUT"])
@rescuer_required(api=True)
def update_incident(incident_id):
    data = request.get_json()
    if not data:
        return jsonify({"success": False, "message": "No update data received"}), 400

    new_status = data.get("status")
    if new_status not in ["active", "responding", "resolved", "pending"]:
        return jsonify({"success": False, "message": "Invalid status"}), 400

    resolved_at = data.get("resolved_at") or (datetime.now().isoformat() if new_status == "resolved" else None)

    connection = get_db()
    cursor = connection.cursor()

    try:
        cursor.execute("""
            UPDATE incidents
            SET status = ?,
                resolved_at = ?
            WHERE id = ?
        """, (new_status, resolved_at, incident_id))

        if new_status == "resolved":
            cursor.execute("DELETE FROM offline_incidents WHERE id = ?", (incident_id,))

        connection.commit()
        affected_rows = cursor.rowcount
        connection.close()

        if affected_rows == 0:
            return jsonify({"success": False, "message": "Incident not found"}), 404

        return jsonify({
            "success": True,
            "message": "Incident status updated",
            "id": incident_id,
            "status": new_status,
            "resolvedAt": resolved_at
        }), 200
    except Exception as e:
        connection.rollback()
        connection.close()
        return jsonify({"success": False, "message": str(e)}), 500


# =========================================================
# =========================================================
# RESPOND / DISPATCH ACTION ENDPOINT
# POST: /api/incidents/<incident_id>/respond
# Sets status to 'responding' (Active team dispatched)
# =========================================================

@app.route("/api/incidents/<incident_id>/respond", methods=["POST"])
@rescuer_required(api=True)
def respond_to_incident_action(incident_id):
    connection = get_db()
    cursor = connection.cursor()

    try:
        cursor.execute("SELECT id, status, people FROM incidents WHERE id = ?", (incident_id,))
        incident = cursor.fetchone()

        if not incident:
            # Fallback auto-registration if incident was generated locally or in demo mode
            data = request.get_json(silent=True) or {}
            inc_type = data.get("type", "Emergency")
            people_count = int(data.get("people", 1))
            cursor.execute("""
                INSERT OR REPLACE INTO incidents (
                    id, type, people, trapped, description, status,
                    latitude, longitude, accuracy, risk_score, risk_level,
                    created_at, patient_name, medical_need
                ) VALUES (?, ?, ?, ?, ?, 'responding', ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                incident_id,
                inc_type,
                people_count,
                data.get("trapped", "no"),
                data.get("description", "Dispatched emergency unit en route"),
                data.get("latitude", 37.7749),
                data.get("longitude", -122.4194),
                data.get("accuracy", 10),
                data.get("risk_score", 60),
                data.get("risk_level", "HIGH"),
                datetime.now().isoformat(),
                data.get("patient_name", f"Patient #{str(incident_id)[-4:]}"),
                data.get("medical_need", "Rapid Medical Response")
            ))
            connection.commit()
            connection.close()
            print(f"\n=================================\nRESQNET: REGISTERED & DISPATCHED\nID: {incident_id}\nStatus: responding\n=================================\n")
            return jsonify({
                "success": True,
                "message": "Incident registered and first responder team dispatched",
                "incident_id": incident_id,
                "status": "responding"
            }), 200

        curr_status = (incident["status"] or "").lower()

        # If already responding
        if curr_status == "responding":
            connection.close()
            return jsonify({
                "success": True,
                "message": "Incident is already in active response",
                "incident_id": incident_id,
                "status": "responding",
                "already_responding": True
            }), 200

        if curr_status == "resolved":
            connection.close()
            return jsonify({
                "success": False,
                "message": "Cannot respond to an already resolved incident",
                "incident_id": incident_id,
                "status": "resolved"
            }), 400

        # Update status to responding
        cursor.execute("""
            UPDATE incidents
            SET status = 'responding'
            WHERE id = ?
        """, (incident_id,))

        connection.commit()
        connection.close()

        print(f"\n=================================\nRESQNET: TEAM RESPONDING\nID: {incident_id}\nStatus: responding\n=================================\n")

        return jsonify({
            "success": True,
            "message": "First responder team dispatched and actively responding",
            "incident_id": incident_id,
            "status": "responding"
        }), 200

    except Exception as e:
        connection.rollback()
        connection.close()
        print("RESQNET Error during respond action:", e)
        return jsonify({
            "success": False,
            "message": f"Database transaction failed: {str(e)}"
        }), 500


@app.route("/api/incidents/<incident_id>/deploy", methods=["POST"])
@rescuer_required(api=True)
def deploy_rescue_team(incident_id):
    """Record a team deployment and place its incident into active response."""
    data = request.get_json(silent=True) or {}
    team_name = (data.get("team_name") or "").strip()
    notes = (data.get("notes") or "").strip()
    if not team_name:
        return jsonify({"success": False, "message": "A rescue team name is required."}), 400

    connection = get_db()
    cursor = connection.cursor()
    try:
        cursor.execute("SELECT id, status FROM incidents WHERE id = ?", (incident_id,))
        incident = cursor.fetchone()
        if not incident:
            return jsonify({"success": False, "message": "Incident not found."}), 404
        if (incident["status"] or "").lower() == "resolved":
            return jsonify({"success": False, "message": "A resolved incident cannot receive a deployment."}), 400

        deployment_id = "DEPLOY-" + uuid.uuid4().hex
        deployed_at = datetime.now().isoformat()
        cursor.execute("""
            INSERT INTO rescue_deployments (id, incident_id, team_name, notes, status, deployed_at)
            VALUES (?, ?, ?, ?, 'deployed', ?)
        """, (deployment_id, incident_id, team_name, notes, deployed_at))
        cursor.execute("UPDATE incidents SET status = 'responding' WHERE id = ?", (incident_id,))
        connection.commit()
        return jsonify({
            "success": True,
            "message": "Rescue team deployed successfully.",
            "incident_id": incident_id,
            "status": "responding",
            "deployment": {"id": deployment_id, "team_name": team_name, "notes": notes, "deployed_at": deployed_at}
        }), 200
    except Exception as e:
        connection.rollback()
        return jsonify({"success": False, "message": f"Deployment failed: {str(e)}"}), 500
    finally:
        connection.close()


# =========================================================
# RESCUE RESOLUTION ENDPOINT
# POST: /api/incidents/<incident_id>/resolve
# Sets status to 'resolved' (Rescued & secured)
# =========================================================

@app.route("/api/incidents/<incident_id>/resolve", methods=["POST"])
@rescuer_required(api=True)
def complete_rescue_action(incident_id):
    connection = get_db()
    cursor = connection.cursor()

    try:
        # Verify incident exists
        cursor.execute("SELECT id, status, people FROM incidents WHERE id = ?", (incident_id,))
        incident = cursor.fetchone()

        resolved_at = datetime.now().isoformat()

        if not incident:
            # Fallback auto-registration if resolving a local/demo item
            data = request.get_json(silent=True) or {}
            inc_type = data.get("type", "Emergency")
            people_count = int(data.get("people", 1))
            cursor.execute("""
                INSERT OR REPLACE INTO incidents (
                    id, type, people, trapped, description, status,
                    latitude, longitude, accuracy, risk_score, risk_level,
                    created_at, resolved_at, patient_name, medical_need
                ) VALUES (?, ?, ?, ?, ?, 'resolved', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                incident_id,
                inc_type,
                people_count,
                data.get("trapped", "no"),
                data.get("description", "Emergency rescue resolved"),
                data.get("latitude", 37.7749),
                data.get("longitude", -122.4194),
                data.get("accuracy", 10),
                data.get("risk_score", 50),
                data.get("risk_level", "LOW"),
                datetime.now().isoformat(),
                resolved_at,
                data.get("patient_name", f"Patient #{str(incident_id)[-4:]}"),
                data.get("medical_need", "Rescue Complete")
            ))
            cursor.execute("DELETE FROM offline_incidents WHERE id = ?", (incident_id,))
            connection.commit()
            connection.close()
            return jsonify({
                "success": True,
                "message": "Rescue completed and recorded",
                "incident_id": incident_id,
                "status": "resolved",
                "resolvedAt": resolved_at,
                "people_saved": people_count
            }), 200

        curr_status = (incident["status"] or "").lower()

        # Idempotency check: If already resolved, do not double-increment
        if curr_status == "resolved":
            connection.close()
            return jsonify({
                "success": True,
                "message": "Incident already resolved",
                "incident_id": incident_id,
                "status": "resolved",
                "already_resolved": True
            }), 200

        # Execute atomic rescue transaction
        cursor.execute("""
            UPDATE incidents
            SET status = 'resolved',
                resolved_at = ?
            WHERE id = ?
        """, (resolved_at, incident_id))

        # Remove from offline pending table if present
        cursor.execute("DELETE FROM offline_incidents WHERE id = ?", (incident_id,))

        connection.commit()
        connection.close()

        print(f"\n=================================\nRESQNET: RESCUE COMPLETED\nID: {incident_id}\nPeople Saved: {incident['people']}\n=================================\n")

        return jsonify({
            "success": True,
            "message": "Rescue completed successfully",
            "incident_id": incident_id,
            "status": "resolved",
            "resolvedAt": resolved_at,
            "people_saved": incident["people"]
        }), 200

    except Exception as e:
        connection.rollback()
        connection.close()
        print("RESQNET Error during rescue resolution:", e)
        return jsonify({
            "success": False,
            "message": f"Database transaction failed: {str(e)}"
        }), 500


# =========================================================
# RISK TEST
# =========================================================

@app.route(
    "/api/risk-test",
    methods=["POST"]
)
def risk_test():

    data = request.get_json()


    if not data:

        return jsonify({

            "success":
                False,

            "message":
                "No test data received"

        }), 400


    result = calculate_risk(
        data
    )


    return jsonify({

        "success":
            True,

        "risk":
            result

    })


# =========================================================
# FIND LOCAL NETWORK IP
# =========================================================

def get_local_ip():

    try:

        hostname = socket.gethostname()


        local_ip = socket.gethostbyname(
            hostname
        )


        if local_ip.startswith("127."):

            connection = socket.socket(
                socket.AF_INET,
                socket.SOCK_DGRAM
            )


            try:

                connection.connect(
                    ("8.8.8.8", 80)
                )

                local_ip = connection.getsockname()[0]

            finally:

                connection.close()


        return local_ip


    except Exception:

        return "127.0.0.1"


# =========================================================
# START SERVER
# =========================================================

if __name__ == "__main__":

    initialize_database()


    local_ip = get_local_ip()


    print("\n=================================")

    print(
        "        RESQNET BACKEND"
    )

    print(
        "================================="
    )


    print(
        "Database: Connected"
    )


    print(
        "Risk Engine: Active"
    )


    print(
        "Resolved Emergency Retention: 24 Hours"
    )


    print(
        "Offline Storage: Active"
    )


    print(
        "Auto Reconnect: Active"
    )


    print(
        "PWA / Service Worker: Enabled"
    )


    print(
        "Respond Endpoint: Active"
    )


    print(
        "Resolve Endpoint: Active"
    )


    print(
        "================================="
    )


    print(
        "THIS LAPTOP:"
    )


    print(
        "http://127.0.0.1:5000"
    )


    print(
        "================================="
    )


    print(
        "OTHER LAPTOPS / MOBILE DEVICES"
    )


    print(
        "ON THE SAME WIFI:"
    )


    print(
        "http://" +
        local_ip +
        ":5000"
    )


    print(
        "================================="
    )


    print(
        "SERVICE WORKER:"
    )


    print(
        "http://" +
        local_ip +
        ":5000/service-worker.js"
    )


    print(
        "================================="
    )


    print(
        "RESQNET SERVER READY"
    )


    print(
        "=================================\n"
    )


    app.run(

        host="0.0.0.0",

        port=5000,

        debug=False,

        threaded=True

    )
