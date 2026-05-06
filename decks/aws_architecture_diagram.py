"""
AWS Architecture Diagram — AI Risk Intelligence Platform

Following official AWS reference architecture conventions:
- Top-to-bottom main flow (Users → Edge → Public → Compute → Data)
- Color-coded edges: Blue=#0066CC (HTTP), Green=#009900 (Data),
  Red=#CC0000 (External API), Gray dashed=#999 (Replication)
- All arrows point DOWN or RIGHT (zero backward/upward arrows)
- Supporting services on the side, out of main flow path
- Official AWS4 icons, orthogonal edges, #545B64 stroke
"""

import os
os.environ["PATH"] += os.pathsep + r"C:\ProgramData\chocolatey\bin"

from diagrams import Diagram, Cluster, Edge
from diagrams.aws.compute import ECS, Fargate
from diagrams.aws.database import RDS, ElastiCache
from diagrams.aws.network import CloudFront, ELB, Route53, NATGateway
from diagrams.aws.storage import S3
from diagrams.aws.security import WAF, SecretsManager
from diagrams.aws.management import Cloudwatch
from diagrams.aws.integration import SNS
from diagrams.aws.devtools import Codepipeline
from diagrams.aws.general import Users, InternetAlt1
from diagrams.aws.engagement import SES

output_dir = os.path.dirname(os.path.abspath(__file__))
output_path = os.path.join(output_dir, "ARIP_AWS_Architecture")

# AWS standard edge colors
HTTP  = "#0066CC"
DATA  = "#009900"
API   = "#CC0000"
GRAY  = "#545B64"

with Diagram(
    "AI Risk Intelligence Platform — AWS Production Architecture",
    filename=output_path,
    show=False,
    direction="TB",
    outformat="png",
    graph_attr={
        "fontsize": "22",
        "bgcolor": "#FFFFFF",
        "pad": "0.4",
        "nodesep": "0.7",
        "ranksep": "0.8",
        "fontname": "Helvetica",
        "labelloc": "t",
        "fontcolor": "#232F3E",
        "dpi": "200",
    },
    node_attr={"fontsize": "10", "fontname": "Helvetica", "fontcolor": "#232F3E"},
    edge_attr={"fontsize": "9", "fontname": "Helvetica", "color": GRAY, "penwidth": "2.0"},
):
    # ── TIER 0: External Actors ──
    users = Users("Users")
    ext = InternetAlt1("Data Sources\n(RSS · NewsAPI)")

    # ── TIER 1: Edge Services ──
    with Cluster("Edge Services", graph_attr={"bgcolor": "#FFFFFF", "pencolor": "#232F3E", "style": "dashed,rounded"}):
        cdn = CloudFront("CloudFront\nCDN")
        waf_svc = WAF("WAF")
        r53 = Route53("Route 53")

    # Flow: Users → Edge (left-to-right within tier, then down)
    users >> Edge(color=HTTP, style="bold") >> cdn
    cdn >> Edge(color=HTTP) >> waf_svc
    waf_svc >> Edge(color=HTTP) >> r53

    # ── TIER 2: Public Subnet ──
    with Cluster("Public Subnet", graph_attr={"bgcolor": "#E9F3E6", "pencolor": "#248814", "style": "rounded", "penwidth": "2"}):
        alb = ELB("ALB")
        nat = NATGateway("NAT GW")

    r53 >> Edge(color=HTTP) >> alb
    ext >> Edge(label="RSS/HTTP", color=GRAY, style="dashed") >> nat

    # ── TIER 3: Private Compute ──
    with Cluster("Private Subnet — ECS Fargate (Auto-scaling)", graph_attr={"bgcolor": "#FFF7EF", "pencolor": "#ED7100", "style": "rounded", "penwidth": "2"}):
        api = ECS("FastAPI\n2-4 tasks\n22 APIs")
        web = ECS("Next.js 15\n2 tasks\n12 pages")
        wrk = ECS("Celery Workers\n2-6 tasks\nAI Pipeline")
        bt = ECS("Celery Beat\nScheduler")

    alb >> Edge(label="/api/*", color=HTTP) >> api
    alb >> Edge(label="/*", color=HTTP) >> web
    nat >> Edge(color=GRAY) >> wrk
    bt >> Edge(style="dashed", color=GRAY) >> wrk

    # AI Pipeline detail
    with Cluster("AI Pipeline (LangGraph · GPT-4o)", graph_attr={"bgcolor": "#FFF2CC", "pencolor": "#D6B656", "style": "dashed,rounded"}):
        orch = Fargate("Orchestrator\n4 Agents")
        ded = Fargate("Dedup Engine\nHash + Cosine")

    wrk >> Edge(color="#ED7100") >> orch
    wrk >> Edge(color="#ED7100") >> ded

    # External API call (→ right, out of VPC)
    openai = InternetAlt1("OpenAI API\nGPT-4o")
    wrk >> Edge(label="via NAT", color=API, style="bold") >> openai

    # ── TIER 4: Data Stores ──
    with Cluster("Private Subnet — Data (Multi-AZ)", graph_attr={"bgcolor": "#EDE7F6", "pencolor": "#3F48CC", "style": "rounded", "penwidth": "2"}):
        pg = RDS("PostgreSQL\nMulti-AZ\nRisks · KRI")
        rd = ElastiCache("Redis\nBroker · Cache")
        n4 = ECS("Neo4j\nGraph DB")
        qd = ECS("Qdrant\nVectors")

    # All data arrows go DOWN (compute → data)
    api >> Edge(label="SQL", color=DATA) >> pg
    wrk >> Edge(label="SQL", color=DATA) >> pg
    wrk >> Edge(label="Broker", color=DATA) >> rd
    orch >> Edge(label="Bolt", color=DATA) >> n4
    ded >> Edge(label="gRPC", color=DATA) >> qd

    # ── TIER 5: Supporting Services (side cluster) ──
    with Cluster("Supporting Services", graph_attr={"bgcolor": "#F8F8F8", "pencolor": "#232F3E", "style": "dashed,rounded"}):
        s3 = S3("S3")
        ses = SES("SES")
        cw = Cloudwatch("CloudWatch")
        sec = SecretsManager("Secrets")
        ci = Codepipeline("CI/CD")
        sns = SNS("SNS")

print(f"Diagram generated: {output_path}.png")
