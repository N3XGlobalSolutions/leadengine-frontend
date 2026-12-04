import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
    Search, User, MessageSquare, Phone, Mail, Calendar,
    ArrowLeft, X, Layout, ChevronRight, CheckCircle, Clock, Filter, RefreshCw,
    CalendarCheck, PhoneCall, Video, Package
} from 'lucide-react';
import { getTenantLeads, getClientById, updateLeadStatus, exportLeads } from '../services/adminService';
import { DashboardLead, Client } from '../types/admin';
import { exportLeadsToCSV } from '../utils/csvExport';
import { getCallBooking, formatBookingDateTime, formatSlotTime } from '../utils/bookingFormat';
import { getChosenProduct, PRODUCT_METADATA_KEYS } from '../utils/chosenProduct';
import type { CallBooking } from '../services/bookingService';
import ConversationViewer from '../components/admin/ConversationViewer';
import { PriorityBadge } from '../components/admin/PriorityBadge';
import { S3LeadInsights } from '../components/admin/S3LeadInsights';
import { S3MaxLeadInsights } from '../components/admin/S3MaxLeadInsights';
import { SkeletonLeadsTable } from '../components/admin/SkeletonLoader';

// ── Booked-call display helpers (lead.metadata.call_booking) ──────────────
// Times are always shown in the booking's own timezone. Formatting is wrapped so a
// malformed timestamp can never crash the whole leads page.
const formatCallStart = (booking: CallBooking): string => {
    try {
        return formatBookingDateTime(booking.start_time, booking.timezone);
    } catch {
        return booking.start_time;
    }
};

/** "Tue, 25 Nov · 10:30 AM – 11:00 AM" */
const formatCallRange = (booking: CallBooking): string => {
    const start = formatCallStart(booking);
    if (!booking.end_time) return start;
    try {
        return `${start} – ${formatSlotTime(booking.end_time, booking.timezone)}`;
    } catch {
        return start;
    }
};

/** Only http(s) links are rendered as clickable meeting links. */
const safeMeetLink = (link?: string | null): string | null =>
    link && /^https?:\/\//i.test(link) ? link : null;

/** Compact pill shown under the lead's name in the table when a call is booked. */
const CallBookingPill = ({ lead }: { lead: unknown }) => {
    const booking = getCallBooking(lead);
    if (!booking) return null;
    const when = formatCallStart(booking);
    return (
        <div
            className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium leading-4 text-emerald-700 ring-1 ring-inset ring-emerald-200"
            title={`Call booked: ${when}${booking.timezone ? ` (${booking.timezone})` : ''}`}
        >
            <CalendarCheck size={12} className="shrink-0" aria-hidden="true" />
            <span className="truncate whitespace-nowrap">Call · {when}</span>
        </div>
    );
};

/** Compact pill shown under the lead's name in the table when the visitor chose a product in the chat. */
const ChosenProductPill = ({ lead }: { lead: unknown }) => {
    const product = getChosenProduct(lead);
    if (!product) return null;
    return (
        <div
            className="mt-1 flex w-fit max-w-full items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium leading-4 text-violet-700 ring-1 ring-inset ring-violet-200"
            title={`Chosen product: ${product.title}`}
        >
            <Package size={12} className="shrink-0" aria-hidden="true" />
            <span className="max-w-[160px] truncate whitespace-nowrap">{product.title}</span>
        </div>
    );
};

/** "Call booked" block (or "call requested" note) for the lead detail drawer header. */
const CallBookingSummary = ({ lead }: { lead: any }) => {
    const booking = getCallBooking(lead);
    if (booking) {
        const meetLink = safeMeetLink(booking.meet_link);
        return (
            <div className="mt-3 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                    <CalendarCheck size={16} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Call booked</div>
                    <div className="text-sm font-semibold text-gray-900 break-words">{formatCallRange(booking)}</div>
                    {booking.timezone && (
                        <div className="text-xs text-gray-500 break-all">{booking.timezone}</div>
                    )}
                    {meetLink && (
                        <a
                            href={meetLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                        >
                            <Video size={14} aria-hidden="true" />
                            Join meeting
                        </a>
                    )}
                </div>
            </div>
        );
    }
    if (lead?.metadata?.call_requested === true) {
        return (
            <div className="mt-3 flex items-center gap-2 text-xs text-gray-500">
                <PhoneCall size={14} className="shrink-0 text-gray-400" aria-hidden="true" />
                <span>Call requested — no time booked yet</span>
            </div>
        );
    }
    return null;
};

export const ClientLeadsPage = () => {
    const { tenantId } = useParams<{ tenantId: string }>();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    // State
    const [client, setClient] = useState<Client | null>(null);
    const [leads, setLeads] = useState<DashboardLead[]>([]);
    const [selectedLead, setSelectedLead] = useState<DashboardLead | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [drawerWidth, setDrawerWidth] = useState(450);

    // Filters
    const [leadSearch, setLeadSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [priorityFilter, setPriorityFilter] = useState('all');
    const [dateSort, setDateSort] = useState<'newest' | 'oldest'>('newest');

    // Load Client & Leads
    useEffect(() => {
        const fetchData = async () => {
            if (!tenantId) return;
            setLoading(true);
            try {
                const [clientData, leadsData] = await Promise.all([
                    getClientById(tenantId),
                    getTenantLeads(tenantId)
                ]);
                setClient(clientData);
                setLeads(leadsData);

                // Check for leadId in URL to open details automatically
                const leadIdFromUrl = searchParams.get('leadId');
                if (leadIdFromUrl) {
                    const leadToSelect = leadsData.find(l => l.id === leadIdFromUrl);
                    if (leadToSelect) {
                        setSelectedLead(leadToSelect);
                    }
                }

            } catch (err) {
                console.error("Failed to fetch leads data", err);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [tenantId]);

    // Handle selection and URL update
    const handleSelectLead = (lead: DashboardLead | null) => {
        setSelectedLead(lead);
        if (lead) {
            setSearchParams({ leadId: lead.id });
        } else {
            setSearchParams({});
        }
    };
    const cleanDisplayValue = (value: string): string => {
        return value
            .replace(/\*\*/g, '')         // Remove markdown bold
            .replace(/\*/g, '')           // Remove remaining asterisks
            .replace(/["'`]/g, '')        // Remove quotes
            .replace(/[.,!?;:]+$/g, '')   // Remove ending punctuation
            .replace(/\s+/g, ' ')
            .trim();
    };

    const handleStatusChange = async (leadId: string, newStatus: string) => {
        try {
            await updateLeadStatus(leadId, newStatus);
            // Update local state
            setLeads(leads.map(l => l.id === leadId ? { ...l, status: newStatus } : l));
            if (selectedLead && selectedLead.id === leadId) {
                setSelectedLead({ ...selectedLead, status: newStatus });
            }
        } catch (e) {
            console.error("Failed to update status", e);
        }
    };
    const handleExport = () => {
        try {
            exportLeadsToCSV(filteredLeads, client.name);
        }
        catch (e) {
            console.log("Failed to export", e);
        }
    }
    // Filter Logic
    const filteredLeads = leads
        .filter(l => {
            const matchesSearch = l.name.toLowerCase().includes(leadSearch.toLowerCase()) ||
                (l as any).email?.toLowerCase().includes(leadSearch.toLowerCase()) ||
                (l as any).phone?.includes(leadSearch);
            const matchesStatus = statusFilter === 'all' || l.status === statusFilter;

            const leadPriority = ((l as any).metadata?.s3_max_lead_output?.lead_priority ||
                (l as any).metadata?.s3_lead_output?.lead_priority ||
                (l as any).metadata?.s2_lead_output?.lead_priority ||
                (l as any).metadata?._s3_priority ||
                (l as any).metadata?._s2_priority)?.toLowerCase();
            const matchesPriority = priorityFilter === 'all' || leadPriority === priorityFilter;

            return matchesSearch && matchesStatus && matchesPriority;
        })
        .sort((a, b) => {
            const dateA = new Date(a.created_at).getTime();
            const dateB = new Date(b.created_at).getTime();
            return dateSort === 'newest' ? dateB - dateA : dateA - dateB;
        });

    if (loading) {
        return <SkeletonLeadsTable rows={8} />;
    }

    if (!client) return <div className="text-center p-10">Client not found</div>;

    const stats = {
        total: leads.length,
        new: leads.filter(l => l.status === 'new').length,
        qualified: leads.filter(l => l.status === 'qualified').length,
        disqualified: leads.filter(l => l.status === 'disqualified').length
    };

    return (
        <div className="min-h-screen bg-gray-50/50 p-3 sm:p-4 lg:p-6 relative flex flex-col">
            <div className="max-w-7xl mx-auto w-full flex-1 flex flex-col space-y-4 sm:space-y-6">

                {/* Header */}
                <header className="flex items-center gap-3 sm:gap-4">
                    <button
                        onClick={() => navigate(`/${tenantId}/dashboard`)}
                        className="p-2 hover:bg-white rounded-full transition-colors flex-shrink-0"
                    >
                        <ArrowLeft size={20} className="text-gray-600" />
                    </button>
                    <div>
                        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">All Leads</h1>
                        <p className="text-gray-500 text-xs sm:text-sm">Manage and view details for {client.name}</p>
                    </div>
                </header>

                <div className="flex-1 flex flex-col lg:flex-row gap-4 sm:gap-6 min-h-0 relative">

                    {/* LEADS LIST CARD */}
                    <div className={`flex-1 bg-white rounded-xl sm:rounded-2xl shadow-sm border border-gray-100 flex flex-col overflow-hidden transition-all duration-300 ${selectedLead ? 'hidden lg:flex lg:w-1/2' : 'w-full'}`}>

                        {/* Toolbar */}
                        <div className="p-3 sm:p-4 border-b border-gray-100 flex flex-col sm:flex-row gap-3 sm:gap-4 items-stretch sm:items-center">
                            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 flex-1">
                                <div className="relative flex-1 sm:flex-initial">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                                    <input
                                        type="text"
                                        placeholder="Search leads..."
                                        className="pl-9 pr-3 py-2 rounded-lg text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-64"
                                        value={leadSearch}
                                        onChange={(e) => setLeadSearch(e.target.value)}
                                    />
                                </div>
                                <select
                                    className="px-3 py-2 rounded-lg text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                >
                                    <option value="all">All Statuses</option>
                                    <option value="new">New</option>
                                    <option value="qualified">Qualified</option>
                                    <option value="disqualified">Disqualified</option>
                                </select>
                                <select
                                    className="px-3 py-2 rounded-lg text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                                    value={priorityFilter}
                                    onChange={(e) => setPriorityFilter(e.target.value)}
                                >
                                    <option value="all">All Priorities</option>
                                    <option value="high">Hot Lead</option>
                                    <option value="medium">Warm Lead</option>
                                    <option value="low">Cold Lead</option>
                                </select>
                                <select
                                    className="px-3 py-2 rounded-lg text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                                    value={dateSort}
                                    onChange={(e) => setDateSort(e.target.value as 'newest' | 'oldest')}
                                >
                                    <option value="newest">Newest First</option>
                                    <option value="oldest">Oldest First</option>
                                </select>
                                <div className="flex-shrink-0">
                                    <button
                                        onClick={handleExport}
                                        className="flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap bg-black text-white px-4 py-2
                                                    rounded-lg hover:bg-neutral-800 transition-all duration-200
                                                    shadow-md active:bg-neutral-500">
                                        {/* Download Icon */}
                                        <svg
                                            xmlns="http://www.w3.org/2000/svg"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            strokeWidth={2}
                                            stroke="currentColor"
                                            className="w-4 h-4 flex-shrink-0"
                                        >
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                d="M12 16V4m0 12l-4-4m4 4l4-4M4 20h16"
                                            />
                                        </svg>

                                        <span className='text-sm font-bold'>Export CSV</span>
                                    </button>
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-2 items-center">
                                <button
                                    onClick={async () => {
                                        if (!tenantId) return;
                                        setRefreshing(true);
                                        const leadsData = await getTenantLeads(tenantId);
                                        setLeads(leadsData);
                                        setRefreshing(false);
                                    }}
                                    disabled={refreshing}
                                    className="p-2 rounded-lg border border-gray-100 bg-white hover:bg-gray-50 text-gray-500 transition-colors"
                                    title="Refresh Leads"
                                >
                                    <RefreshCw size={16} className={`${refreshing ? 'animate-spin' : ''}`} />
                                </button>
                                {['new', 'qualified', 'disqualified'].map(s => (
                                    <div key={s} className="px-2 sm:px-3 py-1 rounded-lg border border-gray-100 text-xs font-medium flex items-center gap-1 sm:gap-2 bg-gray-50">
                                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${s === 'new' ? 'bg-blue-500' : s === 'qualified' ? 'bg-green-500' : 'bg-red-500'}`} />
                                        <span className="capitalize text-gray-600 whitespace-nowrap">{s}: {(stats as any)[s]}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* List Content */}
                        <div className="flex-1 overflow-y-auto overflow-x-auto">
                            <table className="w-full text-left text-sm min-w-[600px]">
                                <thead className="sticky top-0 z-10 bg-gray-50 font-medium text-gray-500 border-b border-gray-100">
                                    <tr>
                                        <th className="px-3 sm:px-6 py-3">Lead Name</th>
                                        <th className="px-3 sm:px-6 py-3">Status</th>
                                        <th className="px-3 sm:px-6 py-3 hidden lg:table-cell">Priority</th>
                                        <th className="px-3 sm:px-6 py-3 hidden sm:table-cell">Contact</th>
                                        <th className="px-3 sm:px-6 py-3 hidden md:table-cell">Captured</th>
                                        <th className="px-3 sm:px-6 py-3 text-right"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {filteredLeads.length === 0 ? (
                                        <tr><td colSpan={6} className="p-8 text-center text-gray-500">No leads found.</td></tr>
                                    ) : filteredLeads.map(lead => {
                                        const leadPriority = (lead as any).metadata?.s3_max_lead_output?.lead_priority ||
                                            (lead as any).metadata?.s3_lead_output?.lead_priority ||
                                            (lead as any).metadata?.s2_lead_output?.lead_priority ||
                                            (lead as any).metadata?._s3_priority ||
                                            (lead as any).metadata?._s2_priority;

                                        return (
                                            <tr
                                                key={lead.id}
                                                onClick={() => handleSelectLead(lead)}
                                                className={`group transition-colors cursor-pointer hover:bg-gray-50 ${selectedLead?.id === lead.id ? 'bg-indigo-50 hover:bg-indigo-50' : ''}`}
                                            >
                                                <td className="px-3 sm:px-6 py-4 font-medium">
                                                    <div className="text-gray-900">{lead.name}</div>
                                                    <CallBookingPill lead={lead} />
                                                    <ChosenProductPill lead={lead} />
                                                </td>
                                                <td className="px-3 sm:px-6 py-4">
                                                    <span className={`inline-flex items-center px-2 sm:px-2.5 py-0.5 rounded-full text-xs font-medium capitalize 
                                                    ${lead.status === 'new' ? 'bg-blue-100 text-blue-800' :
                                                            lead.status === 'qualified' ? 'bg-green-100 text-green-800' :
                                                                lead.status === 'disqualified' ? 'bg-red-100 text-red-800' :
                                                                    'bg-gray-100 text-gray-800'}`}>
                                                        {lead.status}
                                                    </span>
                                                </td>
                                                <td className="px-3 sm:px-6 py-4 hidden lg:table-cell">
                                                    {leadPriority ? (
                                                        <PriorityBadge priority={leadPriority} />
                                                    ) : (
                                                        <span className="text-xs text-gray-400">—</span>
                                                    )}
                                                </td>
                                                <td className="px-3 sm:px-6 py-4 hidden sm:table-cell">
                                                    <div className="space-y-1">
                                                        {(lead as any).email && <div className="flex items-center gap-2 text-xs text-gray-500"><Mail size={12} /> <span className="truncate max-w-[200px]">{(lead as any).email}</span></div>}
                                                        {(lead as any).phone && <div className="flex items-center gap-2 text-xs text-gray-500"><Phone size={12} /> {(lead as any).phone}</div>}
                                                    </div>
                                                </td>
                                                <td className="px-3 sm:px-6 py-4 text-xs text-gray-500 hidden md:table-cell">
                                                    {new Date(lead.created_at).toLocaleDateString()}
                                                </td>
                                                <td className="px-3 sm:px-6 py-4 text-right">
                                                    <ChevronRight size={16} className={`text-gray-300 group-hover:text-indigo-600 transition-colors ${selectedLead?.id === lead.id ? 'text-indigo-600' : ''}`} />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* DETAILS DRAWER / PANEL */}
                    {selectedLead && (
                        <div
                            className="fixed inset-0 lg:relative lg:inset-auto bg-white rounded-xl sm:rounded-2xl shadow-lg border border-gray-100 flex flex-col overflow-hidden z-50 lg:z-auto animate-in slide-in-from-right duration-300"
                            style={typeof window !== 'undefined' && window.innerWidth >= 1024 ? { width: `${drawerWidth}px`, flexShrink: 0 } : {}}
                        >
                            {/* Resize Handle */}
                            <div
                                className="hidden lg:block absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-indigo-500/50 active:bg-indigo-500 z-50 transition-colors"
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    const startX = e.clientX;
                                    const startWidth = drawerWidth;

                                    const onMouseMove = (moveEvent: MouseEvent) => {
                                        const delta = startX - moveEvent.clientX;
                                        const newWidth = startWidth + delta;
                                        const maxWidth = window.innerWidth / 2;
                                        const minWidth = 350;
                                        setDrawerWidth(Math.min(Math.max(newWidth, minWidth), maxWidth));
                                    };

                                    const onMouseUp = () => {
                                        document.removeEventListener('mousemove', onMouseMove);
                                        document.removeEventListener('mouseup', onMouseUp);
                                        document.body.style.cursor = '';
                                    };

                                    document.body.style.cursor = 'ew-resize';
                                    document.addEventListener('mousemove', onMouseMove);
                                    document.addEventListener('mouseup', onMouseUp);
                                }}
                            />

                            <div className="p-4 sm:p-6 border-b border-gray-100 flex justify-between items-start bg-gray-50/50">
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-lg sm:text-xl font-bold text-gray-900 truncate">{selectedLead.name}</h3>
                                    <div className="flex items-center gap-2 mt-2">
                                        <span className="text-xs text-gray-500">Status:</span>
                                        <span className={`text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full
                                            ${selectedLead.status === 'qualified' ? 'bg-green-100 text-green-700' :
                                                selectedLead.status === 'disqualified' ? 'bg-red-100 text-red-700' :
                                                    'bg-blue-100 text-blue-700'}`}>
                                            {selectedLead.status}
                                        </span>
                                        {((selectedLead as any).metadata?.s3_max_lead_output?.lead_priority ||
                                            (selectedLead as any).metadata?.s3_lead_output?.lead_priority ||
                                            (selectedLead as any).metadata?.s2_lead_output?.lead_priority ||
                                            (selectedLead as any).metadata?._s3_priority ||
                                            (selectedLead as any).metadata?._s2_priority) && (
                                                <PriorityBadge priority={
                                                    (selectedLead as any).metadata?.s3_max_lead_output?.lead_priority ||
                                                    (selectedLead as any).metadata?.s3_lead_output?.lead_priority ||
                                                    (selectedLead as any).metadata?.s2_lead_output?.lead_priority ||
                                                    (selectedLead as any).metadata?._s3_priority ||
                                                    (selectedLead as any).metadata?._s2_priority
                                                } />
                                            )}
                                    </div>
                                    <CallBookingSummary lead={selectedLead} />
                                </div>
                                <button onClick={() => handleSelectLead(null)} className="text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0 ml-2">
                                    <X size={24} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-6">
                                {/* Contact Info */}
                                <div className="bg-gray-50 rounded-xl p-3 sm:p-4">
                                    <h4 className="text-sm font-semibold text-gray-900 mb-3">Contact Information</h4>
                                    <div className="space-y-3">
                                        <div className="flex items-center gap-3">
                                            <Mail size={16} className="text-gray-400 flex-shrink-0" />
                                            <span className="text-sm text-gray-700 break-all">{(selectedLead as any).email || 'No email'}</span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <Phone size={16} className="text-gray-400 flex-shrink-0" />
                                            <span className="text-sm text-gray-700">{(selectedLead as any).phone || 'No phone'}</span>
                                        </div>
                                        <div className="flex items-start gap-3">
                                            <Calendar size={16} className="text-gray-400 flex-shrink-0 mt-0.5" />
                                            <span className="text-sm text-gray-700">Captured: {new Date(selectedLead.created_at).toLocaleString()}</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Metadata */}
                                {(selectedLead as any).metadata && (
                                    <div>
                                        <h4 className="text-sm font-semibold text-gray-900 mb-3">Collected Data</h4>
                                        <div className="rounded-xl border border-gray-100 overflow-hidden">
                                            {Object.entries((selectedLead as any).metadata)
                                                .filter(([key]) => key !== 's2_lead_output' && key !== 's3_lead_output' && key !== 's3_max_lead_output' && key !== 'email' &&
                                                    // shown in the "Call booked" block in the header instead
                                                    key !== 'call_booking' && key !== 'call_requested')
                                                .sort(([, valueA], [, valueB]) => {
                                                    const orderA =
                                                        typeof valueA === 'object' &&
                                                            valueA !== null &&
                                                            'order' in valueA
                                                            ? (valueA as any).order
                                                            : 999;

                                                    const orderB =
                                                        typeof valueB === 'object' &&
                                                            valueB !== null &&
                                                            'order' in valueB
                                                            ? (valueB as any).order
                                                            : 999;

                                                    return orderA - orderB;
                                                })
                                                .map(([key, value], i) => {
                                                    let displayKey = key.replace(/_/g, ' ');
                                                    let displayValue = '';
                                                    if (
                                                        typeof value === 'object' &&
                                                        value !== null &&
                                                        'label' in value &&
                                                        'answer' in value
                                                    ) {
                                                        displayKey = (value as any).label;
                                                        displayValue = (value as any).answer || '—';
                                                    } else {
                                                        displayValue =
                                                            typeof value === 'string'
                                                                ? value
                                                                : String(value || '—');
                                                    }

                                                    // Clean the final value (product titles are shown verbatim:
                                                    // clean-up would strip e.g. apostrophes)
                                                    if (!PRODUCT_METADATA_KEYS.has(key)) {
                                                        displayValue = cleanDisplayValue(displayValue);
                                                    }

                                                    return (
                                                        <div key={key} className={`flex flex-col sm:flex-row text-sm p-3 ${i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                                                            <span className="sm:w-1/3 font-medium text-gray-500 capitalize mb-1 sm:mb-0">{displayKey}</span>
                                                            <span className="sm:w-2/3 text-gray-900 break-words">{displayValue}</span>
                                                        </div>
                                                    );
                                                })}
                                        </div>
                                    </div>
                                )}

                                {/* S3 Max Lead Intelligence */}
                                {(selectedLead as any).metadata?.s3_max_lead_output && (
                                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                                        <S3MaxLeadInsights data={(selectedLead as any).metadata.s3_max_lead_output} isDark={false} />
                                    </div>
                                )}

                                {/* S3 Lead Intelligence */}
                                {(selectedLead as any).metadata?.s3_lead_output && !(selectedLead as any).metadata?.s3_max_lead_output && (
                                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                                        <S3LeadInsights data={(selectedLead as any).metadata.s3_lead_output} isDark={false} />
                                    </div>
                                )}

                                {/* Conversation History */}
                                <div className="flex-1 flex flex-col min-h-[300px]">
                                    <h4 className="text-sm font-semibold text-gray-900 mb-3">Conversation History</h4>
                                    <div className="rounded-xl border border-gray-200 overflow-hidden flex-1 h-[300px] sm:h-[400px]">
                                        {(selectedLead as any).conversation_id ? (
                                            <ConversationViewer
                                                conversationId={(selectedLead as any).conversation_id}
                                                config={client.config}
                                            />
                                        ) : (
                                            <div className="flex items-center justify-center h-full text-gray-400 text-sm bg-gray-50">
                                                No conversation linked.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                </div>
            </div>
        </div>
    );
};
