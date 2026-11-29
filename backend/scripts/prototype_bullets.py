import re

def resolve_domain_stack(target_role='', verified_skills=None, missing_skills=None):
    verified_skills = verified_skills or []
    missing_skills = missing_skills or []
    role_lower = str(target_role).lower()
    all_skills_str = ' '.join(verified_skills + missing_skills).lower()

    if any(k in role_lower for k in ['data', 'analyst', 'analytics', 'bi', 'business intelligence', 'tableau', 'power bi']):
        return {
            'key': 'DATA_ANALYTICS',
            'label': 'Data Analytics & Business Intelligence',
            'core_tools': 'SQL, Snowflake, Power BI, Tableau, dbt, Python',
            'primary_tools': ['SQL', 'Snowflake', 'Power BI', 'Tableau', 'dbt'],
            'project_example': 'enterprise dimensional data model and executive KPI dashboard with automated SQL reconciliation',
            'metric_example': 'query runtime reduced by 45% and automated reconciliation across 850k+ daily transactional records',
            'interview_focus': 'live SQL window functions, dimensional schema design, and analytical storytelling with business stakeholders',
            'dm_focus': 'sharing an interactive dashboard walkthrough and automated data reconciliation pipeline repository'
        }
    elif any(k in role_lower for k in ['ai', 'ml', 'machine learning', 'deep learning', 'nlp', 'computer vision', 'data scientist', 'data science']):
        return {
            'key': 'AI_ML',
            'label': 'AI & Machine Learning Engineering',
            'core_tools': 'PyTorch, Hugging Face, LangChain, RAG, Vector DBs, MLflow, Python, Docker',
            'primary_tools': ['PyTorch', 'LangChain', 'RAG Pipelines', 'Vector Databases', 'Python'],
            'project_example': 'production RAG retrieval system with embedding reranking, vector search, and automated evaluation harnesses',
            'metric_example': 'inference latency reduced by 38% and retrieval precision@k lifted from 68% to 91% on production benchmarks',
            'interview_focus': 'retrieval architecture trade-offs, model latency vs accuracy calibration, and live algorithmic problem solving',
            'dm_focus': 'sharing production RAG pipeline architecture benchmarks and model latency optimization repos'
        }
    elif any(k in role_lower for k in ['product', 'pm', 'program manager', 'scrum']):
        return {
            'key': 'PRODUCT_MGMT',
            'label': 'Product Management',
            'core_tools': 'Jira, Figma, Mixpanel, Amplitude, SQL, Product Analytics, PRDs, Roadmaps',
            'primary_tools': ['Product Strategy', 'Mixpanel / Amplitude', 'SQL Analytics', 'PRDs & Roadmaps', 'A/B Testing'],
            'project_example': '0-to-1 feature discovery and cross-functional MVP launch with user retention telemetry',
            'metric_example': 'lifted 30-day user retention by 22% and accelerated feature delivery velocity by 2.5 weeks per sprint',
            'interview_focus': 'product discovery frameworks, customer churn trade-offs, unit economics, and executive stakeholder alignment',
            'dm_focus': 'sharing 1-page product teardowns and customer retention frameworks tailored to target teams'
        }
    elif any(k in role_lower for k in ['devops', 'sre', 'cloud', 'infrastructure', 'platform']):
        return {
            'key': 'DEVOPS_SRE',
            'label': 'DevOps & Site Reliability Engineering',
            'core_tools': 'Terraform, Kubernetes, AWS, GCP, Docker, GitHub Actions, Prometheus, Grafana',
            'primary_tools': ['Terraform', 'Kubernetes', 'AWS / Cloud', 'Docker', 'CI/CD Pipelines'],
            'project_example': 'multi-region infrastructure as code with automated zero-downtime blue/green deployment pipelines',
            'metric_example': 'deployment frequency lifted from bi-weekly to daily with 99.99% uptime and 35% cloud compute cost reduction',
            'interview_focus': 'distributed failure modes, disaster recovery scenarios, cluster autoscaling, and container security',
            'dm_focus': 'sharing Terraform infrastructure-as-code modules and automated Kubernetes zero-downtime deployment repos'
        }
    else:
        # Software Engineering default
        return {
            'key': 'SOFTWARE_ENG',
            'label': 'Software Engineering & Distributed Systems',
            'core_tools': 'Java, TypeScript, Python, PostgreSQL, Redis, Docker, Kubernetes, AWS, Microservices',
            'primary_tools': ['System Architecture', 'APIs & Microservices', 'PostgreSQL / SQL', 'Docker', 'Distributed Caching'],
            'project_example': 'high-throughput microservices architecture with distributed Redis caching and event-driven message queuing',
            'metric_example': 'API response latency reduced by 52% and system throughput scaled to 8,500 requests per second under peak load',
            'interview_focus': 'system design trade-offs, data consistency vs availability, concurrency, and live coding execution',
            'dm_focus': 'sharing production microservices architecture repos and API latency optimization benchmarks'
        }

print("Testing domain resolver:")
print("Data Analyst:", resolve_domain_stack("Data Analyst")['key'])
print("SWE:", resolve_domain_stack("Backend Engineer")['key'])
print("AI:", resolve_domain_stack("AI Analyst")['key'])
print("PM:", resolve_domain_stack("Product Manager")['key'])
