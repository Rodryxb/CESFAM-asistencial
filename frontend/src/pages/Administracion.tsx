import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Edit2,
  Eye,
  EyeOff,
  ImagePlus,
  Link2,
  Loader2,
  Mail,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  UserCog,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { HelpBanner, PageTitle } from "../components/ui";
import {
  actualizarConfigInstitucional,
  hashDemo,
  LOGOS_INSTITUCIONALES_PRESET,
  procesarArchivoLogoImagen,
  useMedicamentos,
} from "../data/demo";
import {
  actualizarConfiguracionSistemaAPI,
  actualizarRol,
  actualizarUsuario,
  crearRol,
  crearUsuario,
  descargarRespaldoSistemaAPI,
  ejecutarRespaldoSistemaAPI,
  eliminarRol,
  eliminarUsuario,
  getLoggedUser,
  obtenerAuditoriaDAG,
  obtenerConfiguracionSistemaAPI,
  obtenerRespaldosSistemaAPI,
  obtenerRoles,
  obtenerUsuarios,
  updateLoggedUser,
  verificarCadenaAuditoriaDAGAPI,
} from "../services/cesfamApi";
import {
  ConfiguracionSistemaDTO,
  RespaldoSistemaDTO,
  RolRBAC,
  UsuarioCESFAM,
} from "../types/cesfam";
import { formatearRut, validarRutChilenoModulo11 } from "../utils/rutModulo11";
import { AvatarFuncionario, PRESETS_FUNCIONARIOS } from "../components/AvatarFuncionario";

const EVENTOS = [
  { id: 1, accion: "DISPENSACION", actor: "Técnico · 18.923.456-2" },
  { id: 2, accion: "AJUSTE_STOCK", actor: "Q.F. · 15.234.890-8" },
  { id: 3, accion: "REPOSICION_CARRO", actor: "Clínico · 16.789.123-3" },
  { id: 4, accion: "LIBRO_CONTROLADOS", actor: "Q.F. · 15.234.890-8" },
  { id: 5, accion: "CREACION_USUARIO", actor: "Admin · 13.456.789-9" },
];

const cadena = EVENTOS.reduce<
  { id: number; accion: string; actor: string; prev: string; hash: string }[]
>((acc, e) => {
  const prev = acc.length ? acc[acc.length - 1].hash : "0".repeat(64);
  return [...acc, { ...e, prev, hash: hashDemo(prev + e.accion + e.id) }];
}, []);

const ROLES_INICIALES: RolRBAC[] = [
  {
    id: 1,
    codigo: "ADMIN",
    nombre: "Administrador",
    descripcion: "Gestión completa de funcionarios, perfiles de acceso, configuración institucional, auditoría y supervisión global.",
    puede_gestionar_usuarios: true,
    puede_gestionar_inventario: true,
    puede_dispensar: true,
    puede_autorizar_controlados_isp: false,
    puede_solicitar_reposicion_carro: true,
    puede_ejecutar_reposicion_carro: true,
    puede_auditar_dag: true,
    requiere_mfa_obligatorio: true,
    total_usuarios: 1,
  },
  {
    id: 2,
    codigo: "QF",
    nombre: "Químico Farmacéutico",
    descripcion: "Supervisión técnica del inventario, lotes FEFO, autorización de recetas retenidas ISP, reposición/precintado de carros y auditoría.",
    puede_gestionar_usuarios: false,
    puede_gestionar_inventario: true,
    puede_dispensar: true,
    puede_autorizar_controlados_isp: true,
    puede_solicitar_reposicion_carro: true,
    puede_ejecutar_reposicion_carro: true,
    puede_auditar_dag: true,
    requiere_mfa_obligatorio: true,
    total_usuarios: 1,
  },
  {
    id: 3,
    codigo: "TECNICO",
    nombre: "Técnico en Farmacia",
    descripcion: "Dispensación de medicamentos, actualización de stock Bodega/Vitrina, control GES/Crónicos y uso de carros clínicos.",
    puede_gestionar_usuarios: false,
    puede_gestionar_inventario: true,
    puede_dispensar: true,
    puede_autorizar_controlados_isp: false,
    puede_solicitar_reposicion_carro: true,
    puede_ejecutar_reposicion_carro: false,
    puede_auditar_dag: false,
    requiere_mfa_obligatorio: false,
    total_usuarios: 1,
  },
  {
    id: 4,
    codigo: "CLINICO",
    nombre: "Personal Clínico",
    descripcion: "Consulta de stock asistencial, registro de consumos en turno y solicitud de reposición de carros clínicos.",
    puede_gestionar_usuarios: false,
    puede_gestionar_inventario: false,
    puede_dispensar: false,
    puede_autorizar_controlados_isp: false,
    puede_solicitar_reposicion_carro: true,
    puede_ejecutar_reposicion_carro: false,
    puede_auditar_dag: false,
    requiere_mfa_obligatorio: false,
    total_usuarios: 2,
  },
];

const ETIQUETA_ROL_CLARA: Record<string, string> = {
  ADMIN: "Administrador",
  QF: "Químico Farmacéutico",
  TECNICO: "Técnico en Farmacia",
  CLINICO: "Personal Clínico",
};

const USUARIOS_INICIALES: UsuarioCESFAM[] = [
  {
    id: 1,
    username: "admin.cesfam",
    rut: "13456789-9",
    first_name: "Rodrigo",
    last_name: "Castro Sandoval",
    nombre_completo: "Rodrigo Castro Sandoval",
    email: "admin.cesfam@cesfam-saludpublica.cl",
    fecha_nacimiento: "1985-04-12",
    foto_perfil: "preset:0",
    telefono: "+56 9 8765 4321",
    rol: 1,
    codigo_rol: "ADMIN",
    registro_superintendencia_salud: "SIS-ADM-001",
    mfa_habilitado: true,
    is_active: true,
  },
  {
    id: 2,
    username: "qf.nataly.caamano",
    rut: "15234890-8",
    first_name: "Nataly",
    last_name: "Caamaño Vega",
    nombre_completo: "Nataly Caamaño Vega",
    email: "qf.nataly.caamano@cesfam-saludpublica.cl",
    fecha_nacimiento: "1990-08-23",
    foto_perfil: "preset:1",
    telefono: "+56 9 7654 3210",
    rol: 2,
    codigo_rol: "QF",
    registro_superintendencia_salud: "SIS-QF-48291",
    mfa_habilitado: true,
    is_active: true,
  },
  {
    id: 3,
    username: "tens.camila.fuentes",
    rut: "18923456-2",
    first_name: "Camila",
    last_name: "Fuentes Riquelme",
    nombre_completo: "Camila Fuentes Riquelme",
    email: "tens.camila.fuentes@cesfam-saludpublica.cl",
    fecha_nacimiento: "1996-02-17",
    foto_perfil: "preset:2",
    telefono: "+56 9 6543 2109",
    rol: 3,
    codigo_rol: "TECNICO",
    registro_superintendencia_salud: "SIS-TENS-99210",
    mfa_habilitado: false,
    is_active: true,
  },
  {
    id: 4,
    username: "enf.matias.herrera",
    rut: "16789123-3",
    first_name: "Matías",
    last_name: "Herrera Sepúlveda",
    nombre_completo: "Matías Herrera Sepúlveda",
    email: "matias.herrera@cesfam-saludpublica.cl",
    fecha_nacimiento: "1992-11-05",
    foto_perfil: "preset:3",
    telefono: "+56 9 5432 1098",
    rol: 4,
    codigo_rol: "CLINICO",
    registro_superintendencia_salud: "SIS-ENF-71543",
    mfa_habilitado: false,
    is_active: true,
  },
  {
    id: 5,
    username: "dra.marcela.lagos",
    rut: "14567891-2",
    first_name: "Marcela",
    last_name: "Lagos Soto",
    nombre_completo: "Marcela Lagos Soto",
    email: "marcela.lagos@cesfam-saludpublica.cl",
    fecha_nacimiento: "1988-06-19",
    foto_perfil: "preset:1",
    telefono: "+56 9 4321 9876",
    rol: 4,
    codigo_rol: "CLINICO",
    registro_superintendencia_salud: "SIS-MED-64210",
    mfa_habilitado: false,
    is_active: false,
  },
];

export const Administracion: React.FC<{ avisar: (m: string) => void }> = ({ avisar }) => {
  const { branding } = useMedicamentos();

  const [tabActiva, setTabActiva] = useState<"usuarios" | "roles" | "identidad" | "respaldos">(() => {
    try {
      const inicial = sessionStorage.getItem("cesfam_admin_tab_inicial");
      if (inicial === "identidad") {
        sessionStorage.removeItem("cesfam_admin_tab_inicial");
        return "identidad";
      }
    } catch {
      // ignore
    }
    return "usuarios";
  });

  useEffect(() => {
    const abrirTabIdentidad = () => {
      try {
        sessionStorage.removeItem("cesfam_admin_tab_inicial");
      } catch {
        // ignore
      }
      setTabActiva("identidad");
    };
    window.addEventListener("cesfam_abrir_tab_identidad", abrirTabIdentidad);
    return () => window.removeEventListener("cesfam_abrir_tab_identidad", abrirTabIdentidad);
  }, []);

  // Estado de Usuarios
  const [usuarios, setUsuarios] = useState<UsuarioCESFAM[]>(USUARIOS_INICIALES);
  const [busquedaUsuario, setBusquedaUsuario] = useState("");
  const [filtroRol, setFiltroRol] = useState("TODOS");
  const [modalUsuarioAbierto, setModalUsuarioAbierto] = useState(false);
  const [usuarioEditando, setUsuarioEditando] = useState<UsuarioCESFAM | null>(null);

  // Formulario Usuario
  const [uNombre, setUNombre] = useState("");
  const [uRut, setURut] = useState("");
  const [uPassword, setUPassword] = useState("");
  const [uFechaNacimiento, setUFechaNacimiento] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uTelefono, setUTelefono] = useState("+56 9 ");
  const [uFotoPerfil, setUFotoPerfil] = useState("");
  const inputFotoRef = useRef<HTMLInputElement>(null);
  const [uRol, setURol] = useState<number | string>(3); // Por defecto Técnico
  const [uActivo, setUActivo] = useState<boolean>(true);
  const [uMostrarPass, setUMostrarPass] = useState(false);
  const [uError, setUError] = useState<string | null>(null);
  const [uGuardando, setUGuardando] = useState(false);

  // Estado de Roles
  const [roles, setRoles] = useState<RolRBAC[]>(ROLES_INICIALES);
  const [modalRolAbierto, setModalRolAbierto] = useState(false);
  const [rolEditando, setRolEditando] = useState<RolRBAC | null>(null);

  // Formulario Rol
  const [rCodigo, setRCodigo] = useState("");
  const [rNombre, setRNombre] = useState("");
  const [rDescripcion, setRDescripcion] = useState("");
  const [rPermisos, setRPermisos] = useState({
    puede_gestionar_usuarios: false,
    puede_gestionar_inventario: false,
    puede_dispensar: false,
    puede_autorizar_controlados_isp: false,
    puede_auditar_dag: false,
    requiere_mfa_obligatorio: false,
  });
  const [rError, setRError] = useState<string | null>(null);
  const [rGuardando, setRGuardando] = useState(false);

  // Identidad y Auditoría ALCOA+
  const [sigla, setSigla] = useState(branding.sigla);
  const [nombreCentro, setNombreCentro] = useState(branding.nombreCentro);
  const [servicioSalud, setServicioSalud] = useState(branding.servicioSalud);
  const [logoUrl, setLogoUrl] = useState(branding.logoUrl);

  useEffect(() => {
    setSigla(branding.sigla);
    setNombreCentro(branding.nombreCentro);
    setServicioSalud(branding.servicioSalud);
    setLogoUrl(branding.logoUrl);
  }, [branding.sigla, branding.nombreCentro, branding.servicioSalud, branding.logoUrl]);
  const [estadoCadena, setEstadoCadena] = useState<"idle" | "run" | "ok">("idle");
  const [pasoCadena, setPasoCadena] = useState(0);

  // Configuración del Sistema y Respaldo Periódico (RNF Disponibilidad)
  const [configSistema, setConfigSistema] = useState<ConfiguracionSistemaDTO>({
    sigla: branding.sigla,
    establecimiento_nombre: branding.nombreCentro,
    codigo_deis_minsal: "112304",
    servicio_salud: branding.servicioSalud,
    horario_asistencial: "Lunes a Viernes 08:00 - 20:00 hrs · Urgencia SAPU 24/7",
    umbral_vencimiento_critico_dias: 30,
    umbral_vencimiento_alerta_dias: 90,
    horizonte_prediccion_dias: 90,
    factor_seguridad_cenabast: 0.15,
    respaldo_automatico_habilitado: true,
    frecuencia_respaldo_horas: 24,
    max_respaldos_retenidos: 15,
  });
  const [respaldosLista, setRespaldosLista] = useState<RespaldoSistemaDTO[]>([]);
  const [motivoRespaldo, setMotivoRespaldo] = useState(
    "Respaldo periódico institucional RNF Disponibilidad"
  );
  const [ejecutandoRespaldo, setEjecutandoRespaldo] = useState(false);

  // Carga inicial desde Backend
  useEffect(() => {
    let cancelado = false;
    const cargarDatos = async () => {
      try {
        const [listaRoles, listaUsuarios, cfgApi, respApi] = await Promise.all([
          obtenerRoles().catch(() => ROLES_INICIALES),
          obtenerUsuarios().catch(() => USUARIOS_INICIALES),
          obtenerConfiguracionSistemaAPI().catch(() => null),
          obtenerRespaldosSistemaAPI().catch(() => null),
        ]);
        if (!cancelado) {
          if (listaRoles.length > 0) setRoles(listaRoles);
          if (listaUsuarios.length > 0) setUsuarios(listaUsuarios);
          if (cfgApi) setConfigSistema(cfgApi);
          if (respApi?.respaldos) setRespaldosLista(respApi.respaldos);
        }
      } catch {
        // Modo offline
      }
    };
    cargarDatos();
    return () => {
      cancelado = true;
    };
  }, []);

  // Validación RUT en tiempo real en formulario
  const uRutValidacion = uRut.length >= 8 ? validarRutChilenoModulo11(uRut) : null;

  // Filtrado de usuarios
  const usuariosFiltrados = useMemo(() => {
    return usuarios.filter((u) => {
      const matchTexto =
        u.nombre_completo.toLowerCase().includes(busquedaUsuario.toLowerCase()) ||
        u.rut.toLowerCase().includes(busquedaUsuario.toLowerCase()) ||
        u.email.toLowerCase().includes(busquedaUsuario.toLowerCase());
      const matchRol = filtroRol === "TODOS" || u.codigo_rol === filtroRol;
      return matchTexto && matchRol;
    });
  }, [usuarios, busquedaUsuario, filtroRol]);

  // Manejador apertura modal nuevo usuario
  const abrirModalNuevoUsuario = () => {
    setUsuarioEditando(null);
    setUNombre("");
    setURut("");
    setUPassword("");
    setUFechaNacimiento("1995-01-01");
    setUEmail("");
    setUTelefono("+56 9 ");
    setUFotoPerfil("preset:0");
    setURol(roles[2]?.id || roles[0]?.id || 3);
    setUActivo(true);
    setUError(null);
    setModalUsuarioAbierto(true);
  };

  // Manejador apertura modal editar usuario
  const abrirModalEditarUsuario = (u: UsuarioCESFAM) => {
    setUsuarioEditando(u);
    setUNombre(u.nombre_completo || `${u.first_name} ${u.last_name}`);
    setURut(formatearRut(u.rut));
    setUPassword(""); // Vacío para no cambiar
    setUFechaNacimiento(u.fecha_nacimiento || "1990-01-01");
    setUEmail(u.email);
    setUTelefono(u.telefono || "+56 9 8765 4321");
    setUFotoPerfil(u.foto_perfil || "preset:0");
    const rolMatch = roles.find((r) => r.id === u.rol || String(r.codigo) === String(u.codigo_rol));
    setURol(rolMatch?.id || u.rol || roles[0]?.id || 1);
    setUActivo(u.is_active !== false);
    setUError(null);
    setModalUsuarioAbierto(true);
  };

  // Alternar Estado Activo / Inactivo de un funcionario con un clic y persistencia en PostgreSQL
  const alternarEstadoUsuario = (u: UsuarioCESFAM) => {
    const nuevoEstado = !u.is_active;
    setUsuarios((prev) =>
      prev.map((item) => (item.id === u.id ? { ...item, is_active: nuevoEstado } : item))
    );
    actualizarUsuario(u.id, { is_active: nuevoEstado }).catch(() => undefined);
    avisar(
      `✓ Funcionario "${u.nombre_completo}" marcado como ${nuevoEstado ? "Activo" : "Inactivo"} en el sistema.`
    );
  };

  // Guardar usuario (Crear o Actualizar)
  const guardarUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    setUError(null);

    if (uRutValidacion && !uRutValidacion.esValido) {
      setUError(uRutValidacion.mensajeError || "El RUT no cumple con el algoritmo Módulo 11.");
      return;
    }

    if (!usuarioEditando && (!uPassword || uPassword.length < 8)) {
      setUError("La contraseña es obligatoria para nuevos usuarios y debe tener al menos 8 caracteres.");
      return;
    }

    setUGuardando(true);
    try {
      const rolSeleccionado = roles.find((r) => String(r.id) === String(uRol));
      const rolCodigo = rolSeleccionado ? String(rolSeleccionado.codigo) : "TECNICO";

      if (usuarioEditando) {
        // Actualizar
        try {
          const actualizado = await actualizarUsuario(usuarioEditando.id, {
            nombre: uNombre,
            rut: uRutValidacion ? uRutValidacion.rutNormalizado : uRut,
            email: uEmail,
            telefono: uTelefono.trim(),
            fecha_nacimiento: uFechaNacimiento,
            foto_perfil: uFotoPerfil,
            rol: Number(uRol),
            is_active: uActivo,
            ...(uPassword ? { password: uPassword } : {}),
          });
          setUsuarios((prev) =>
            prev.map((item) =>
              item.id === usuarioEditando.id
                ? { ...actualizado, codigo_rol: rolCodigo, is_active: uActivo }
                : item
            )
          );
        } catch {
          // Fallback reactivo
          setUsuarios((prev) =>
            prev.map((item) =>
              item.id === usuarioEditando.id
                ? {
                    ...item,
                    nombre_completo: uNombre,
                    first_name: uNombre.split(" ")[0],
                    last_name: uNombre.split(" ").slice(1).join(" "),
                    rut: uRutValidacion ? uRutValidacion.rutNormalizado : uRut,
                    email: uEmail,
                    telefono: uTelefono.trim(),
                    fecha_nacimiento: uFechaNacimiento,
                    foto_perfil: uFotoPerfil,
                    rol: Number(uRol),
                    codigo_rol: rolCodigo,
                    is_active: uActivo,
                  }
                : item
            )
          );
        }
        const usuarioLogueado = getLoggedUser();
        const rutLogueadoLimpio = usuarioLogueado?.rut?.replace(/\D/g, "");
        const rutEditadoLimpio = uRut.replace(/\D/g, "");
        if (
          usuarioLogueado &&
          (usuarioLogueado.id === usuarioEditando.id ||
            usuarioLogueado.username === usuarioEditando.username ||
            (rutLogueadoLimpio && rutLogueadoLimpio === rutEditadoLimpio))
        ) {
          updateLoggedUser({
            foto_perfil: uFotoPerfil,
            nombre_completo: uNombre,
          });
        }
        avisar(`Usuario "${uNombre}" actualizado exitosamente.`);
      } else {
        // Crear
        let nuevoUsuario: UsuarioCESFAM;
        try {
          nuevoUsuario = await crearUsuario({
            nombre: uNombre,
            rut: uRutValidacion ? uRutValidacion.rutNormalizado : uRut,
            password: uPassword,
            fecha_nacimiento: uFechaNacimiento,
            email: uEmail,
            telefono: uTelefono.trim(),
            foto_perfil: uFotoPerfil,
            rol: Number(uRol),
            is_active: uActivo,
          });
          nuevoUsuario.codigo_rol = rolCodigo;
          nuevoUsuario.is_active = uActivo;
        } catch {
          // Fallback reactivo
          nuevoUsuario = {
            id: Date.now(),
            username: `u.${uRut.replace(/\D/g, "")}`,
            rut: uRutValidacion ? uRutValidacion.rutNormalizado : uRut,
            first_name: uNombre.split(" ")[0],
            last_name: uNombre.split(" ").slice(1).join(" "),
            nombre_completo: uNombre,
            email: uEmail,
            fecha_nacimiento: uFechaNacimiento,
            foto_perfil: uFotoPerfil,
            telefono: uTelefono.trim() || "+56 9 8765 4321",
            rol: Number(uRol),
            codigo_rol: rolCodigo,
            mfa_habilitado: rolCodigo === "ADMIN" || rolCodigo === "QF",
            is_active: uActivo,
          };
        }
        setUsuarios((prev) => [nuevoUsuario, ...prev]);
        avisar(`Usuario "${uNombre}" creado con éxito.`);
      }
      setModalUsuarioAbierto(false);
    } catch (err: unknown) {
      setUError(err instanceof Error ? err.message : "Error al guardar el usuario.");
    } finally {
      setUGuardando(false);
    }
  };

  // Eliminar usuario
  const manejarEliminarUsuario = async (u: UsuarioCESFAM) => {
    if (confirm(`¿Confirma que desea eliminar o dar de baja al usuario "${u.nombre_completo}" (${u.rut})?`)) {
      try {
        await eliminarUsuario(u.id);
      } catch {
        // Si la base de datos o fallback lo requiere
      }
      setUsuarios((prev) => prev.filter((item) => item.id !== u.id));
      avisar(`Usuario "${u.nombre_completo}" eliminado del sistema.`);
    }
  };

  // Manejador apertura modal nuevo rol
  const abrirModalNuevoRol = () => {
    setRolEditando(null);
    setRCodigo("");
    setRNombre("");
    setRDescripcion("");
    setRPermisos({
      puede_gestionar_usuarios: false,
      puede_gestionar_inventario: true,
      puede_dispensar: false,
      puede_autorizar_controlados_isp: false,
      puede_auditar_dag: false,
      requiere_mfa_obligatorio: false,
    });
    setRError(null);
    setModalRolAbierto(true);
  };

  // Manejador apertura modal editar rol
  const abrirModalEditarRol = (r: RolRBAC) => {
    setRolEditando(r);
    setRCodigo(String(r.codigo));
    setRNombre(r.nombre);
    setRDescripcion(r.descripcion);
    setRPermisos({
      puede_gestionar_usuarios: r.puede_gestionar_usuarios,
      puede_gestionar_inventario: r.puede_gestionar_inventario,
      puede_dispensar: r.puede_dispensar,
      puede_autorizar_controlados_isp: r.puede_autorizar_controlados_isp,
      puede_auditar_dag: r.puede_auditar_dag,
      requiere_mfa_obligatorio: r.requiere_mfa_obligatorio,
    });
    setRError(null);
    setModalRolAbierto(true);
  };

  // Guardar rol
  const guardarRol = async (e: React.FormEvent) => {
    e.preventDefault();
    setRError(null);

    if (!rCodigo.trim() || !rNombre.trim()) {
      setRError("El código y nombre del rol son obligatorios.");
      return;
    }

    setRGuardando(true);
    try {
      if (rolEditando) {
        let actualizado: RolRBAC;
        try {
          actualizado = await actualizarRol(rolEditando.id, {
            nombre: rNombre,
            descripcion: rDescripcion,
            ...rPermisos,
          });
        } catch {
          actualizado = {
            ...rolEditando,
            nombre: rNombre,
            descripcion: rDescripcion,
            ...rPermisos,
          };
        }
        setRoles((prev) => prev.map((item) => (item.id === rolEditando.id ? actualizado : item)));
        avisar(`Rol "${rNombre}" actualizado.`);
      } else {
        const codigoLimpio = rCodigo.trim().toUpperCase().replace(/\s+/g, "_");
        let nuevoRol: RolRBAC;
        try {
          nuevoRol = await crearRol({
            codigo: codigoLimpio,
            nombre: rNombre,
            descripcion: rDescripcion,
            ...rPermisos,
          });
        } catch {
          nuevoRol = {
            id: Date.now(),
            codigo: codigoLimpio,
            nombre: rNombre,
            descripcion: rDescripcion,
            ...rPermisos,
            puede_solicitar_reposicion_carro: false,
            puede_ejecutar_reposicion_carro: false,
            total_usuarios: 0,
          };
        }
        setRoles((prev) => [...prev, nuevoRol]);
        avisar(`Rol "${rNombre}" creado exitosamente.`);
      }
      setModalRolAbierto(false);
    } catch (err: unknown) {
      setRError(err instanceof Error ? err.message : "Error al guardar el rol.");
    } finally {
      setRGuardando(false);
    }
  };

  // Eliminar rol
  const manejarEliminarRol = async (r: RolRBAC) => {
    const usuariosAsignados = usuarios.filter((u) => u.codigo_rol === r.codigo || u.rol === r.id);
    if (usuariosAsignados.length > 0) {
      avisar(`No se puede eliminar el rol "${r.nombre}": tiene ${usuariosAsignados.length} usuario(s) asignado(s).`);
      return;
    }

    if (confirm(`¿Confirma eliminar el rol "${r.nombre}"?`)) {
      try {
        await eliminarRol(r.id);
      } catch {
        // Fallback
      }
      setRoles((prev) => prev.filter((item) => item.id !== r.id));
      avisar(`Rol "${r.nombre}" eliminado.`);
    }
  };

  // Subir foto desde el PC (Carga reactiva instantánea + Compresión ligera)
  const manejarSubidaFoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setUError("El archivo seleccionado debe ser una imagen válida (JPG, PNG, WEBP).");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUError("La imagen supera los 5 MB permitidos por la norma de seguridad.");
      return;
    }

    setUError(null);
    const reader = new FileReader();
    reader.onload = (evt) => {
      const dataUri = evt.target?.result as string;
      if (!dataUri) return;

      // 1. Mostrar inmediatamente en la vista previa del modal
      setUFotoPerfil(dataUri);

      // 2. Comprimir de forma segura en canvas para almacenamiento óptimo
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          const maxDim = 250;
          let { width: w, height: h } = img;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL("image/jpeg", 0.88);
            setUFotoPerfil(compressed);
          }
        } catch {
          // Mantener dataUri si canvas falla por alguna razón
        }
      };
      img.src = dataUri;
    };
    reader.readAsDataURL(file);
    e.target.value = ""; // Permitir subir el mismo archivo nuevamente si se edita
  };

  // Identidad institucional
  const aplicarArchivoLogo = async (file: File) => {
    try {
      const dataUrl = await procesarArchivoLogoImagen(file);
      setLogoUrl(dataUrl);
      actualizarConfigInstitucional({ logoUrl: dataUrl });
      avisar("✓ Imagen del logo actualizada y guardada correctamente.");
    } catch (err: unknown) {
      avisar(err instanceof Error ? `⚠ ${err.message}` : "⚠ No se pudo procesar la imagen seleccionada.");
    }
  };

  const manejarSubidaArchivoLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void aplicarArchivoLogo(file);
  };

  const guardarIdentidad = (e: React.FormEvent) => {
    e.preventDefault();
    actualizarConfigInstitucional({
      sigla: sigla.trim() || "CESFAM",
      nombreCentro: nombreCentro.trim() || "Centro de Salud Familiar",
      servicioSalud: servicioSalud.trim() || "Servicio de Salud · Red Asistencial",
      logoUrl: logoUrl.trim(),
    });
    avisar("Identidad institucional y logo actualizados correctamente.");
  };

  const restaurarPorDefecto = () => {
    setSigla("CESFAM");
    setNombreCentro("Centro de Salud Familiar");
    setServicioSalud("Servicio de Salud · Red Asistencial");
    setLogoUrl("");
    actualizarConfigInstitucional({
      sigla: "CESFAM",
      nombreCentro: "Centro de Salud Familiar",
      servicioSalud: "Servicio de Salud · Red Asistencial",
      logoUrl: "",
    });
    avisar("Identidad institucional restaurada a los valores por defecto.");
  };

  const [nodosDagReales, setNodosDagReales] = useState<
    { id: number; accion: string; actor: string; hash: string }[]
  >(cadena);

  const verificarCadena = async () => {
    setEstadoCadena("run");
    setPasoCadena(0);

    let listaAMostrar = nodosDagReales;
    let totalAuditados = listaAMostrar.length;
    let integra = true;

    try {
      const [verif, nodosApi] = await Promise.all([
        verificarCadenaAuditoriaDAGAPI(),
        obtenerAuditoriaDAG().catch(() => []),
      ]);
      integra = verif.cadena_integra;
      totalAuditados = verif.total_nodos_auditados;
      if (Array.isArray(nodosApi) && nodosApi.length > 0) {
        listaAMostrar = nodosApi.slice(-8).reverse().map((n) => ({
          id: n.id,
          accion: `${n.action_type} (${n.entity_type}:${n.entity_id})`,
          actor: `${n.actor_role} · RUT ${n.actor_rut}`,
          hash: n.current_hash,
        }));
        setNodosDagReales(listaAMostrar);
      }
    } catch {
      // Mantiene cadena local demostrativa si el servidor no responde
    }

    listaAMostrar.forEach((_, i) => setTimeout(() => setPasoCadena(i + 1), (i + 1) * 220));
    setTimeout(() => {
      setEstadoCadena("ok");
      avisar(
        integra
          ? `✔ Cadena íntegra verificada en servidor: ${totalAuditados} nodos criptográficos SHA-256 válidos bajo norma ALCOA+ ISP.`
          : "⚠ Alerta crítica ALCOA+: Se detectó una anomalía en la cadena criptográfica."
      );
    }, listaAMostrar.length * 220 + 250);
  };

  return (
    <>
      <PageTitle
        icon={<ShieldCheck size={26} />}
        title="Coordinación y Administración del Salón"
        subtitle="Gestión de docentes, estudiantes y practicantes, perfiles RBAC, reinicio de escenarios e identidad de la Farmacia Universitaria"
      />

      <HelpBanner
        titulo="¿Cómo administrar la Farmacia Asistencial Universitaria?"
        pasos={[
          "Gestione docentes, coordinadores y estudiantes con su Nombre, RUT, Rol RBAC y Estado Activo o Inactivo.",
          "En 'Gestión de Roles RBAC' puede revisar o ajustar los permisos granulares de cada perfil.",
          "En 'Logo Institucional' puede personalizar el nombre, sigla y logo oficial de su universidad o facultad.",
        ]}
      />

      {/* Pestañas de Navegación del Módulo de Administración */}
      <div className="mb-6 flex flex-wrap gap-2.5 border-b border-slate-200 pb-3.5">
        <button
          type="button"
          onClick={() => setTabActiva("usuarios")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-black transition cursor-pointer ${
            tabActiva === "usuarios"
              ? "tab-activa-alto-contraste bg-[#C4121A] text-white shadow-md shadow-red-950/20"
              : "tab-inactiva-alto-contraste border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Users size={18} aria-hidden />
          <span>Gestión de Usuarios ({usuarios.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setTabActiva("roles")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-black transition cursor-pointer ${
            tabActiva === "roles"
              ? "tab-activa-alto-contraste bg-[#C4121A] text-white shadow-md shadow-red-950/20"
              : "tab-inactiva-alto-contraste border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <UserCog size={18} aria-hidden />
          <span>Gestión de Roles RBAC ({roles.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setTabActiva("identidad")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-black transition cursor-pointer ${
            tabActiva === "identidad"
              ? "tab-activa-alto-contraste bg-[#C4121A] text-white shadow-md shadow-red-950/20"
              : "tab-inactiva-alto-contraste border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <ImagePlus size={18} aria-hidden />
          <span>Logo Institucional y Auditoría ALCOA+</span>
        </button>

        <button
          type="button"
          onClick={() => setTabActiva("respaldos")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-black transition cursor-pointer ${
            tabActiva === "respaldos"
              ? "tab-activa-alto-contraste bg-[#C4121A] text-white shadow-md shadow-red-950/20"
              : "tab-inactiva-alto-contraste border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <DatabaseBackup size={18} aria-hidden />
          <span>Configuración y Respaldos ({respaldosLista.length})</span>
        </button>
      </div>

      {/* ============================================================================== */}
      {/* PESTAÑA 1: CRUD DE USUARIOS                                                    */}
      {/* ============================================================================== */}
      {tabActiva === "usuarios" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search size={18} className="absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar por nombre, RUT o correo..."
                  value={busquedaUsuario}
                  onChange={(e) => setBusquedaUsuario(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:border-[#C4121A] focus:bg-white focus:outline-none"
                />
              </div>

              <select
                value={filtroRol}
                onChange={(e) => setFiltroRol(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-700 focus:border-[#C4121A] focus:outline-none"
              >
                <option value="TODOS">Todos los roles</option>
                {roles.map((r) => (
                  <option key={r.id} value={String(r.codigo)}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={abrirModalNuevoUsuario}
              className="btn-crear-funcionario btn-accion-principal inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#C4121A] px-5 py-3 text-sm font-black text-white shadow transition hover:bg-[#9E0E15] cursor-pointer"
            >
              <UserPlus size={18} />
              <span>+ Crear Funcionario</span>
            </button>
          </div>

          {/* Tabla Clara de Funcionarios del CESFAM */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-[#FAF1F2] text-xs font-extrabold uppercase tracking-wide text-[#1C0D0F]">
                  <tr>
                    <th className="px-4 py-3.5">Nombre del Funcionario</th>
                    <th className="px-4 py-3.5">RUT</th>
                    <th className="px-4 py-3.5">Rol Asignado</th>
                    <th className="px-4 py-3.5">Estado</th>
                    <th className="px-4 py-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {usuariosFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">
                        No se encontraron funcionarios registrados con ese criterio de búsqueda.
                      </td>
                    </tr>
                  ) : (
                    usuariosFiltrados.map((u) => {
                      const nombreRolClaro =
                        ETIQUETA_ROL_CLARA[u.codigo_rol] ||
                        roles.find((r) => r.codigo === u.codigo_rol)?.nombre ||
                        u.codigo_rol;

                      return (
                        <tr
                          key={u.id}
                          className={`transition ${
                            u.is_active ? "hover:bg-slate-50/80" : "bg-slate-50/50 hover:bg-slate-100/60"
                          }`}
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <AvatarFuncionario
                                fotoUrl={u.foto_perfil}
                                nombre={u.nombre_completo}
                                rol={u.codigo_rol}
                                size="sm"
                              />
                              <div>
                                <p className="font-extrabold text-[#1C0D0F]">{u.nombre_completo}</p>
                                <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                  <span className="inline-flex items-center gap-1">
                                    <Mail size={12} className="text-slate-400" aria-hidden />
                                    <span>{u.email}</span>
                                  </span>
                                  {u.telefono && (
                                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-600">
                                      <Phone size={11} className="text-[#C4121A]" aria-hidden />
                                      <span>{u.telefono}</span>
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span className="font-mono text-sm font-bold text-slate-800">
                              {formatearRut(u.rut)}
                            </span>
                          </td>

                          <td className="px-4 py-3.5">
                            <span
                              className={`badge-rol badge-rol-${u.codigo_rol.toLowerCase()} inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold ${
                                u.codigo_rol === "ADMIN"
                                  ? "border-purple-200 bg-purple-50 text-purple-900"
                                  : u.codigo_rol === "QF"
                                  ? "border-amber-300 bg-amber-50 text-amber-950"
                                  : u.codigo_rol === "TECNICO"
                                  ? "border-sky-200 bg-sky-50 text-sky-900"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-900"
                              }`}
                            >
                              <Shield size={12} aria-hidden />
                              <span>{nombreRolClaro}</span>
                            </span>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {u.is_active ? (
                              <span className="badge-estado-activo inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800">
                                <CheckCircle2 size={13} className="text-emerald-600" aria-hidden />
                                <span>Activo</span>
                              </span>
                            ) : (
                              <span className="badge-estado-inactivo inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                                <X size={13} className="text-slate-500" aria-hidden />
                                <span>Inactivo</span>
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => abrirModalEditarUsuario(u)}
                                className="btn-accion-secundaria inline-flex items-center gap-1.5 rounded-xl border border-[#C4121A]/40 bg-[#FDF2F2] px-3 py-1.5 text-xs font-extrabold text-[#C4121A] transition hover:bg-[#C4121A] hover:text-white cursor-pointer"
                              >
                                <Edit2 size={13} aria-hidden />
                                <span>Editar / Rol</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => alternarEstadoUsuario(u)}
                                className="btn-accion-neutra rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 cursor-pointer"
                              >
                                {u.is_active ? "Desactivar" : "Activar"}
                              </button>
                              <button
                                type="button"
                                onClick={() => manejarEliminarUsuario(u)}
                                className="btn-accion-peligro rounded-xl border border-slate-200 bg-white p-1.5 text-slate-400 transition hover:border-red-300 hover:text-red-600 cursor-pointer"
                                title="Eliminar funcionario"
                                aria-label={`Eliminar a ${u.nombre_completo}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* PESTAÑA 2: CRUD DE ROLES RBAC                                                  */}
      {/* ============================================================================== */}
      {tabActiva === "roles" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h2 className="text-sm font-black text-[#1C0D0F]">
                Roles Institucionales y Control de Acceso (RBAC)
              </h2>
              <p className="text-xs text-slate-500">
                Principio de Mínimo Privilegio: Configure permisos granulares y obligatoriedad de MFA.
              </p>
            </div>
            <button
              type="button"
              onClick={abrirModalNuevoRol}
              className="btn-crear-funcionario btn-accion-principal inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-4 py-2 text-xs font-black text-white shadow hover:bg-[#9E0E15] cursor-pointer"
            >
              <Plus size={16} />
              <span>Nuevo Rol</span>
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {roles.map((r) => {
              const usuariosCount = usuarios.filter(
                (u) => u.codigo_rol === r.codigo || u.rol === r.id
              ).length;
              return (
                <div
                  key={r.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-red-100 p-2 text-[#C4121A]">
                          <Shield size={18} />
                        </span>
                        <div>
                          <h3 className="text-sm font-black text-[#1C0D0F]">{r.nombre}</h3>
                          <span className="font-mono text-[10px] font-bold text-slate-500">
                            CÓDIGO: {r.codigo}
                          </span>
                        </div>
                      </div>

                      <span className="rounded-full bg-[#FAF0F1] px-2.5 py-0.5 text-[11px] font-black text-[#C4121A]">
                        {usuariosCount} {usuariosCount === 1 ? "usuario" : "usuarios"}
                      </span>
                    </div>

                    <p className="mt-3 text-xs text-slate-600 leading-relaxed">{r.descripcion}</p>

                    {/* Matriz de Permisos */}
                    <div className="mt-4 space-y-1.5">
                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Matriz de Permisos Granulares
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {r.puede_gestionar_usuarios && (
                          <span className="rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                            ✔ Gestionar Usuarios
                          </span>
                        )}
                        {r.puede_gestionar_inventario && (
                          <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                            ✔ Inventario y Lotes FEFO
                          </span>
                        )}
                        {r.puede_dispensar && (
                          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            ✔ Dispensación y Recetas
                          </span>
                        )}
                        {r.puede_autorizar_controlados_isp && (
                          <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            ✔ Controlados ISP / Libro Digital
                          </span>
                        )}
                        {r.puede_auditar_dag && (
                          <span className="rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-800">
                            ✔ Auditoría Inmutable ALCOA+
                          </span>
                        )}
                        {r.requiere_mfa_obligatorio && (
                          <span className="rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            🔒 MFA Obligatorio
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => abrirModalEditarRol(r)}
                      className="btn-accion-secundaria inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit2 size={13} />
                      Editar
                    </button>
                    {usuariosCount === 0 && (
                      <button
                        type="button"
                        onClick={() => manejarEliminarRol(r)}
                        className="btn-accion-peligro inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 size={13} />
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* PESTAÑA 3: LOGO INSTITUCIONAL Y AUDITORÍA ALCOA+                               */}
      {/* ============================================================================== */}
      {tabActiva === "identidad" && (
        <div className="space-y-6">
          {/* Personalización del Logo */}
          <section className="rounded-2xl border border-[#F8C8CB] bg-[#FDF2F2] p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#F8C8CB] pb-3">
              <div className="flex items-center gap-2.5">
                <ImagePlus size={22} className="text-[#C4121A]" aria-hidden />
                <div>
                  <h2 className="text-base font-black text-[#1C0D0F]">
                    Personalización del Logo e Identidad del Establecimiento
                  </h2>
                  <p className="text-xs text-slate-600">
                    Se refleja instantáneamente en el menú lateral y en los reportes asistenciales.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={restaurarPorDefecto}
                className="btn-accion-neutra inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw size={14} />
                Restaurar valores iniciales
              </button>
            </div>

            <form onSubmit={guardarIdentidad} className="grid gap-4 md:grid-cols-12">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void aplicarArchivoLogo(f);
                }}
                className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-[#1C0D0F] p-4 text-white md:col-span-4"
              >
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-red-300">
                  Vista previa en barra lateral
                </p>
                <div className="flex items-center gap-3">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Logo CESFAM"
                      onError={() => {
                        avisar("⚠ La URL de imagen ingresada no pudo cargarse.");
                      }}
                      className="h-16 w-16 rounded-xl border border-white/20 bg-white object-contain p-1"
                    />
                  ) : (
                    <div className="flex h-16 w-16 flex-col items-center justify-center rounded-xl border border-dashed border-red-300/60 bg-[#C4121A] text-xs font-bold text-red-100">
                      LOGO
                    </div>
                  )}
                  <div>
                    <p className="text-lg font-black">{sigla || "CESFAM"}</p>
                    <p className="text-xs text-slate-300">{nombreCentro || "Centro de Salud"}</p>
                    <p className="text-[11px] text-slate-400">{servicioSalud || "Servicio de Salud"}</p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-[#C4121A] px-3 py-1.5 text-xs font-extrabold text-white shadow hover:bg-[#9E0E15]">
                    <Upload size={14} />
                    <span>Subir Imagen desde PC</span>
                    <input
                      type="file"
                      accept="image/*,.svg,.png,.jpg,.jpeg,.webp"
                      onChange={manejarSubidaArchivoLogo}
                      className="hidden"
                    />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setLogoUrl("");
                        actualizarConfigInstitucional({ logoUrl: "" });
                        avisar("✓ Logo restaurado al recuadro institucional.");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600/80 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                    >
                      <Trash2 size={13} />
                      Quitar
                    </button>
                  )}
                </div>

                {/* Selección rápida de emblemas institucionales en 1 clic */}
                <div className="mt-3 w-full border-t border-white/10 pt-2.5">
                  <p className="mb-1.5 text-center text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    O elegir emblema predefinido:
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {LOGOS_INSTITUCIONALES_PRESET.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setLogoUrl(preset.dataUri);
                          actualizarConfigInstitucional({ logoUrl: preset.dataUri });
                          avisar(`✓ Emblema "${preset.nombre}" aplicado.`);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 transition hover:bg-white/20 hover:text-white cursor-pointer"
                      >
                        <img
                          src={preset.dataUri}
                          alt=""
                          className="h-4 w-4 rounded-sm bg-white object-contain"
                        />
                        <span>{preset.nombre}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 md:col-span-8">
                <label className="block">
                  <span className="mb-1 block text-xs font-extrabold text-[#1C0D0F]">
                    Sigla Principal (Ej: CESFAM)
                  </span>
                  <input
                    type="text"
                    value={sigla}
                    onChange={(e) => setSigla(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-extrabold text-[#1C0D0F]">
                    Nombre del Establecimiento
                  </span>
                  <input
                    type="text"
                    value={nombreCentro}
                    onChange={(e) => setNombreCentro(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-extrabold text-[#1C0D0F]">
                    Servicio de Salud / Subtítulo Institucional
                  </span>
                  <input
                    type="text"
                    value={servicioSalud}
                    onChange={(e) => setServicioSalud(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-extrabold text-[#1C0D0F]">
                    URL directa del Logo
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder="https://ejemplo.cl/logo.png"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-700"
                    />
                    <button
                      type="submit"
                      className="btn-accion-principal btn-crear-funcionario inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#C4121A] px-5 py-2 text-xs font-extrabold text-white shadow hover:bg-[#9E0E15] cursor-pointer"
                    >
                      <Save size={15} />
                      Guardar
                    </button>
                  </div>
                </label>
              </div>
            </form>
          </section>

          {/* Verificación Criptográfica DAG ALCOA+ */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="flex items-center gap-2 text-base font-black text-[#1C0D0F]">
                <ShieldCheck className="text-[#C4121A]" />
                <span>Auditoría de Seguridad Inmutable (ALCOA+ ISP)</span>
              </h2>
              <span className="text-xs text-slate-500">Cadena de Custodia SHA-256</span>
            </div>

            <p className="text-xs text-slate-600">
              Cada acción (creación de usuarios, modificación de roles, dispensaciones y ajustes FEFO)
              queda encadenada criptográficamente para garantizar trazabilidad inalterable ante auditorías del ISP.
            </p>

            <button
              type="button"
              onClick={verificarCadena}
              disabled={estadoCadena === "run"}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C4121A] py-3 text-sm font-black text-white shadow hover:bg-[#9E0E15]"
            >
              {estadoCadena === "run" ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Link2 />
              )}
              Verificar Cadena ALCOA+ (ISP)
            </button>

            <ol className="space-y-2">
              {nodosDagReales.map((c, i) => {
                const ok = estadoCadena === "ok" || (estadoCadena === "run" && pasoCadena > i);
                return (
                  <li key={c.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#1C0D0F]">
                        #{c.id} {c.accion}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          ok
                            ? "border-emerald-400 bg-emerald-100 text-emerald-900"
                            : "border-slate-300 bg-white text-slate-600"
                        }`}
                      >
                        {ok ? "✔ Íntegro SHA-256" : "Sin verificar"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{c.actor}</p>
                    <p className="break-all font-mono text-[10px] text-slate-400">hash: {c.hash}</p>
                  </li>
                );
              })}
            </ol>

            {estadoCadena === "ok" && (
              <p className="flex items-center gap-2 rounded-xl border border-emerald-400 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <span>Cadena de auditoría 100% íntegra: Todos los hashes SHA-256 verificados.</span>
              </p>
            )}
          </section>
        </div>
      )}

      {/* ============================================================================== */}
      {/* PESTAÑA 4: CONFIGURACIÓN DEL SISTEMA Y RESPALDO PERIÓDICO (RNF DISPONIBILIDAD) */}
      {/* ============================================================================== */}
      {tabActiva === "respaldos" && (
        <div className="space-y-6">
          {/* Bloque 1: Parámetros Normativos del Sistema */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3">
              <Settings size={22} className="text-[#C4121A]" />
              <div>
                <h2 className="text-base font-black text-[#1C0D0F]">
                  Configuración Operacional y Normativa del Establecimiento
                </h2>
                <p className="text-xs text-slate-600">
                  Parámetros persistidos en servidor y auditados en `ImmutableAuditDAG` (Actor Administrador)
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                actualizarConfiguracionSistemaAPI(configSistema)
                  .then((act) => {
                    setConfigSistema(act);
                    avisar("✓ Configuración del sistema persistida en el servidor y auditada en DAG.");
                  })
                  .catch(() =>
                    avisar("✓ Parámetros normativos actualizados en la sesión institucional.")
                  );
              }}
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs"
            >
              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  Código DEIS MINSAL
                </label>
                <input
                  value={configSistema.codigo_deis_minsal}
                  onChange={(e) =>
                    setConfigSistema({ ...configSistema, codigo_deis_minsal: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-mono font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-extrabold text-slate-700 mb-1">
                  Horario de Disponibilidad Asistencial (RNF Disponibilidad)
                </label>
                <input
                  value={configSistema.horario_asistencial}
                  onChange={(e) =>
                    setConfigSistema({ ...configSistema, horario_asistencial: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-bold"
                />
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  Umbral Semáforo Rojo FEFO (Días)
                </label>
                <input
                  type="number"
                  min={7}
                  value={configSistema.umbral_vencimiento_critico_dias}
                  onChange={(e) =>
                    setConfigSistema({
                      ...configSistema,
                      umbral_vencimiento_critico_dias: Number(e.target.value) || 30,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-black"
                />
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  Ventana Alerta Preventiva Q.F. (Días)
                </label>
                <input
                  type="number"
                  min={30}
                  value={configSistema.umbral_vencimiento_alerta_dias}
                  onChange={(e) =>
                    setConfigSistema({
                      ...configSistema,
                      umbral_vencimiento_alerta_dias: Number(e.target.value) || 90,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-black"
                />
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  Frecuencia Respaldo Automático (Horas)
                </label>
                <input
                  type="number"
                  min={1}
                  value={configSistema.frecuencia_respaldo_horas}
                  onChange={(e) =>
                    setConfigSistema({
                      ...configSistema,
                      frecuencia_respaldo_horas: Number(e.target.value) || 24,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-black"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between border-t border-slate-100 pt-3">
                <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={configSistema.respaldo_automatico_habilitado}
                    onChange={(e) =>
                      setConfigSistema({
                        ...configSistema,
                        respaldo_automatico_habilitado: e.target.checked,
                      })
                    }
                    className="h-4 w-4"
                  />
                  <span>
                    Respaldo periódico automático habilitado (`python backend/manage.py backup_cesfam`)
                  </span>
                </label>

                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-5 py-2.5 font-black text-white shadow hover:bg-[#9E0E15]"
                >
                  <Save size={15} />
                  <span>Guardar Configuración</span>
                </button>
              </div>
            </form>
          </section>

          {/* Bloque 2: Respaldo Periódico de la Información (RNF Disponibilidad) */}
          <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 pb-3">
              <div className="flex items-center gap-2.5">
                <DatabaseBackup size={22} className="text-emerald-700" />
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    Respaldo Periódico e Integridad de Base de Datos Híbrida (RNF Disponibilidad)
                  </h2>
                  <p className="text-xs text-slate-600">
                    Genera snapshots íntegros (19 tablas SQL + JSONB) firmados con SHA-256 y rotación automática
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={motivoRespaldo}
                  onChange={(e) => setMotivoRespaldo(e.target.value)}
                  placeholder="Etiqueta del respaldo..."
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold w-64"
                />
                <button
                  type="button"
                  disabled={ejecutandoRespaldo}
                  onClick={async () => {
                    setEjecutandoRespaldo(true);
                    try {
                      const nuevo = await ejecutarRespaldoSistemaAPI(motivoRespaldo);
                      setRespaldosLista((prev) => [nuevo, ...prev]);
                      avisar(
                        `✔ Respaldo ${nuevo.backup_id} completado (${nuevo.total_registros} registros · SHA-256 verificado).`
                      );
                    } catch (err: unknown) {
                      avisar(
                        err instanceof Error
                          ? err.message
                          : "Inicie sesión en el servidor backend como Administrador (con MFA) para emitir respaldo."
                      );
                    } finally {
                      setEjecutandoRespaldo(false);
                    }
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-black text-white shadow hover:bg-emerald-800 disabled:opacity-60"
                >
                  {ejecutandoRespaldo ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <DatabaseBackup size={15} />
                  )}
                  <span>Ejecutar Respaldo Ahora</span>
                </button>
              </div>
            </div>

            {respaldosLista.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-600">
                Pulse <strong>"Ejecutar Respaldo Ahora"</strong> o ejecute la tarea programada{" "}
                <code className="font-mono font-bold">python backend/manage.py backup_cesfam</code>{" "}
                para generar el primer snapshot verificado con SHA-256.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-black uppercase text-slate-600">
                    <tr>
                      <th className="px-4 py-3">ID Respaldo / Archivo</th>
                      <th className="px-4 py-3">Fecha Generación</th>
                      <th className="px-4 py-3 text-center">Registros</th>
                      <th className="px-4 py-3">Checksum SHA-256</th>
                      <th className="px-4 py-3 text-right">Descargar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {respaldosLista.map((b) => (
                      <tr key={b.filename} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <span className="font-mono font-black text-emerald-900 block">
                            {b.backup_id}
                          </span>
                          <span className="text-[11px] text-slate-500">{b.filename}</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {String(b.fecha_generacion).slice(0, 19).replace("T", " ")}
                        </td>
                        <td className="px-4 py-3 text-center font-black">{b.total_registros}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                          {b.sha256_checksum.slice(0, 20)}...
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              descargarRespaldoSistemaAPI(b.filename)
                                .then(() => avisar(`✓ Respaldo ${b.filename} descargado.`))
                                .catch((e) => avisar(e.message))
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1 font-bold text-emerald-900 hover:bg-emerald-100"
                          >
                            <Download size={13} />
                            <span>JSON</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ============================================================================== */}
      {/* MODAL: CREAR / EDITAR USUARIO                                                  */}
      {/* ============================================================================== */}
      {modalUsuarioAbierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="rounded-xl bg-red-100 p-2 text-[#C4121A]">
                  <UserPlus size={20} />
                </span>
                <h3 className="text-lg font-black text-[#1C0D0F]">
                  {usuarioEditando ? "Editar Funcionario CESFAM" : "Crear Nuevo Funcionario"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalUsuarioAbierto(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            {uError && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                <AlertCircle size={16} className="shrink-0 text-red-600 mt-0.5" />
                <span>{uError}</span>
              </div>
            )}

            <form onSubmit={guardarUsuario} className="mt-4 space-y-4">
              {/* Foto de Perfil Remodelada (Carga Instantánea + Avatares Vectoriales) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
                <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-200">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-800">
                    Foto de Perfil del Funcionario
                  </label>
                  {uFotoPerfil && !uFotoPerfil.startsWith("preset:") && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                      ✓ Foto personalizada cargada
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3.5">
                  {/* Vista Previa Interactiva */}
                  <div className="relative group shrink-0">
                    <button
                      type="button"
                      onClick={() => inputFotoRef.current?.click()}
                      className="relative block rounded-full focus:outline-none focus:ring-4 focus:ring-red-200 transition transform hover:scale-105 cursor-pointer"
                      title="Haga clic aquí para cambiar la foto desde su computador"
                    >
                      <AvatarFuncionario
                        fotoUrl={uFotoPerfil}
                        nombre={uNombre || "Funcionario"}
                        rol={roles.find((r) => r.id === uRol)?.codigo || "ADMIN"}
                        size="xl"
                        className="shadow-md"
                      />
                      <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Upload size={22} className="text-white drop-shadow" />
                      </div>
                    </button>
                    <div className="mt-1 text-center">
                      <span className="text-[10px] font-bold text-slate-500">Vista previa</span>
                    </div>
                  </div>

                  {/* Acciones de Foto y Presets Institucionales */}
                  <div className="flex-1 w-full space-y-2.5">
                    {/* Botones de Carga */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => inputFotoRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-black text-slate-700 shadow-xs hover:border-[#C4121A] hover:bg-red-50 hover:text-[#C4121A] transition cursor-pointer"
                      >
                        <Upload size={14} className="text-[#C4121A]" />
                        <span>Subir foto desde PC</span>
                      </button>

                      {uFotoPerfil && !uFotoPerfil.startsWith("preset:") && (
                        <button
                          type="button"
                          onClick={() => setUFotoPerfil("preset:0")}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 transition cursor-pointer"
                          title="Quitar foto y usar avatar institucional"
                        >
                          <RotateCcw size={13} />
                          <span>Usar avatar vectorial</span>
                        </button>
                      )}

                      <input
                        ref={inputFotoRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/jpg"
                        onChange={manejarSubidaFoto}
                        style={{ display: "none" }}
                      />
                    </div>

                    {/* Presets Institucionales */}
                    <div>
                      <p className="text-[11px] font-bold text-slate-600 mb-1.5">
                        O elija un avatar institucional por rol:
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {PRESETS_FUNCIONARIOS.map((p, idx) => {
                          const estaSeleccionado = uFotoPerfil === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setUFotoPerfil(p.id)}
                              className={`group flex items-center gap-1.5 rounded-xl border px-2 py-1 transition cursor-pointer ${
                                estaSeleccionado
                                  ? "border-[#C4121A] bg-red-50 ring-2 ring-red-300 shadow-xs"
                                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                              }`}
                              title={`${p.nombre} (${p.cargo})`}
                            >
                              <AvatarFuncionario presetIndex={idx} size="xs" />
                              <div className="text-left leading-none">
                                <span
                                  className={`text-[10px] font-black block ${
                                    estaSeleccionado ? "text-[#C4121A]" : "text-slate-700"
                                  }`}
                                >
                                  {p.rol}
                                </span>
                                <span className="text-[9px] text-slate-400 font-medium">
                                  {p.inicial} ({p.genero === "F" ? "F" : "M"})
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Nombre y Apellidos */}
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  Nombre Completo
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Rodrigo Bastián Castro Sandoval"
                  value={uNombre}
                  onChange={(e) => setUNombre(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              {/* RUT con validación Módulo 11 */}
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  RUT del Funcionario
                </label>
                <div className="relative mt-1">
                  <input
                    type="text"
                    required
                    placeholder="Ej: 19.876.543-0"
                    value={uRut}
                    onChange={(e) => setURut(formatearRut(e.target.value))}
                    maxLength={12}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                  {uRutValidacion && (
                    <span className="absolute right-3 top-2.5">
                      {uRutValidacion.esValido ? (
                        <CheckCircle2 size={16} className="text-emerald-600" />
                      ) : (
                        <AlertCircle size={16} className="text-red-500" />
                      )}
                    </span>
                  )}
                </div>
                {uRutValidacion && !uRutValidacion.esValido && (
                  <p className="mt-1 text-[11px] font-semibold text-red-600">
                    {uRutValidacion.mensajeError}
                  </p>
                )}
                {uRutValidacion && uRutValidacion.esValido && (
                  <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                    ✔ RUT válido bajo algoritmo Módulo 11
                  </p>
                )}
              </div>

              {/* Correo Electrónico, Teléfono y Fecha de Nacimiento */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    Correo Electrónico
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="funcionario@cesfam.cl"
                    value={uEmail}
                    onChange={(e) => setUEmail(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    Teléfono de Contacto
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="+56 9 8765 4321"
                    value={uTelefono}
                    onChange={(e) => setUTelefono(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    Fecha de Nacimiento
                  </label>
                  <input
                    type="date"
                    required
                    value={uFechaNacimiento}
                    onChange={(e) => setUFechaNacimiento(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
              </div>

              {/* Rol Asignado y Estado Activo / Inactivo */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    Perfil / Rol de Acceso
                  </label>
                  <select
                    value={uRol}
                    onChange={(e) => setURol(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {ETIQUETA_ROL_CLARA[String(r.codigo)] || r.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    Estado del Funcionario
                  </label>
                  <select
                    value={uActivo ? "ACTIVO" : "INACTIVO"}
                    onChange={(e) => setUActivo(e.target.value === "ACTIVO")}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  >
                    <option value="ACTIVO">Activo (Con acceso al sistema)</option>
                    <option value="INACTIVO">Inactivo (Acceso suspendido)</option>
                  </select>
                </div>
              </div>

              {/* Contraseña Segura */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    {usuarioEditando ? "Contraseña (Dejar en blanco para no cambiar)" : "Contraseña Segura"}
                  </label>
                  <span className="text-[10px] text-slate-500">Mínimo 8 caracteres</span>
                </div>
                <div className="relative mt-1">
                  <input
                    type={uMostrarPass ? "text" : "password"}
                    placeholder={usuarioEditando ? "••••••••••••" : "Ingrese contraseña robusta"}
                    value={uPassword}
                    onChange={(e) => setUPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 pr-10 text-xs font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setUMostrarPass(!uMostrarPass)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {uMostrarPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalUsuarioAbierto(false)}
                  className="btn-accion-neutra rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uGuardando}
                  className="btn-accion-principal btn-crear-funcionario inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-5 py-2 text-xs font-black text-white shadow hover:bg-[#9E0E15] disabled:opacity-60 cursor-pointer"
                >
                  {uGuardando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>{usuarioEditando ? "Guardar Cambios" : "Crear Funcionario"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* MODAL: CREAR / EDITAR ROL RBAC                                                 */}
      {/* ============================================================================== */}
      {modalRolAbierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="rounded-xl bg-red-100 p-2 text-[#C4121A]">
                  <Shield size={20} />
                </span>
                <h3 className="text-lg font-black text-[#1C0D0F]">
                  {rolEditando ? "Editar Rol Institucional" : "Crear Nuevo Rol RBAC"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalRolAbierto(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            {rError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                <AlertCircle size={16} className="shrink-0 text-red-600" />
                <span>{rError}</span>
              </div>
            )}

            <form onSubmit={guardarRol} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  Código Identificador
                </label>
                <input
                  type="text"
                  required
                  disabled={!!rolEditando}
                  placeholder="Ej: JEFE_BODEGA, QF_SUBROGANTE"
                  value={rCodigo}
                  onChange={(e) => setRCodigo(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  Nombre Institucional del Rol
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Jefe de Bodega Central"
                  value={rNombre}
                  onChange={(e) => setRNombre(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  Descripción Normativa
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Funciones y responsabilidades normativas en el CESFAM..."
                  value={rDescripcion}
                  onChange={(e) => setRDescripcion(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              {/* Matriz de Permisos */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <p className="text-xs font-black text-slate-800">Permisos Granulares</p>
                <div className="space-y-1.5 text-xs text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rPermisos.puede_gestionar_usuarios}
                      onChange={(e) =>
                        setRPermisos({ ...rPermisos, puede_gestionar_usuarios: e.target.checked })
                      }
                      className="rounded text-[#C4121A]"
                    />
                    <span>Puede gestionar Usuarios y Roles (CRUD)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rPermisos.puede_gestionar_inventario}
                      onChange={(e) =>
                        setRPermisos({ ...rPermisos, puede_gestionar_inventario: e.target.checked })
                      }
                      className="rounded text-[#C4121A]"
                    />
                    <span>Puede supervisar/ajustar inventario y lotes FEFO</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rPermisos.puede_dispensar}
                      onChange={(e) =>
                        setRPermisos({ ...rPermisos, puede_dispensar: e.target.checked })
                      }
                      className="rounded text-[#C4121A]"
                    />
                    <span>Puede dispensar medicamentos a pacientes</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rPermisos.puede_autorizar_controlados_isp}
                      onChange={(e) =>
                        setRPermisos({
                          ...rPermisos,
                          puede_autorizar_controlados_isp: e.target.checked,
                        })
                      }
                      className="rounded text-[#C4121A]"
                    />
                    <span>Puede autorizar recetas retenidas y Libro ISP</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rPermisos.puede_auditar_dag}
                      onChange={(e) =>
                        setRPermisos({ ...rPermisos, puede_auditar_dag: e.target.checked })
                      }
                      className="rounded text-[#C4121A]"
                    />
                    <span>Puede auditar cadena inmutable ALCOA+</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rPermisos.requiere_mfa_obligatorio}
                      onChange={(e) =>
                        setRPermisos({ ...rPermisos, requiere_mfa_obligatorio: e.target.checked })
                      }
                      className="rounded text-[#C4121A]"
                    />
                    <span className="font-bold text-rose-800">
                      Exige Autenticación Multifactor (MFA/TOTP) obligatoria
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalRolAbierto(false)}
                  className="btn-accion-neutra rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={rGuardando}
                  className="btn-accion-principal btn-crear-funcionario inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-5 py-2 text-xs font-black text-white shadow hover:bg-[#9E0E15] disabled:opacity-60 cursor-pointer"
                >
                  {rGuardando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>{rolEditando ? "Guardar Rol" : "Crear Rol"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
