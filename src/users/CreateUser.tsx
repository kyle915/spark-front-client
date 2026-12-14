import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import Layout from "@/layout/Layout";
import FormInputText from "@shared/FormInputText";
import { useMutation } from "react-relay/hooks";
import { CreateUserMutation } from "@/api/mutations/CreateUserMutation";
import type { CreateUserMutation as CreateUserMutationType } from "@/api/mutations/__generated__/CreateUserMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { fetchQuery, graphql } from "react-relay";
import type { GraphQLTaggedNode } from "react-relay";
import environment from "@api/relay/environment";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { ArrowLeft, Loader2, SaveIcon, XCircle } from "lucide-react";

type RoleOption = "CLIENT" | "AMBASSADOR" | "SPARK";

type CreateUserFormValues = {
  firstName: string;
  email: string;
  password1: string;
  password2: string;
  role: RoleOption | null;
  tenantId?: string;
};

const CreateUser = () => {
  const { tenantId } = useAuthStore();
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const [commitCreate, isCreating] =
    useMutation<CreateUserMutationType>(CreateUserMutation);
  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [profilePreview, setProfilePreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (!profileFile) {
      setProfilePreview(null);
      return;
    }
    const url = URL.createObjectURL(profileFile);
    setProfilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [profileFile]);

  const {
    control,
    handleSubmit,
    watch,
    setError,
    clearErrors,
    formState: { isSubmitting },
  } = useForm<CreateUserFormValues>({
    defaultValues: {
      firstName: "",
      email: "",
      password1: "",
      password2: "",
      role: "CLIENT",
      tenantId: tenantId || "",
    },
  });

  const password1 = watch("password1");
  const password2 = watch("password2");

  // Live password match validation
  useEffect(() => {
    if (password2 && password1 !== password2) {
      setError("password2", {
        type: "validate",
        message: "Passwords do not match",
      });
    } else {
      clearErrors("password2");
    }
  }, [password1, password2, setError, clearErrors]);

  const GetUploadUrlQuery: GraphQLTaggedNode = graphql`
    query CreateUser_GetUploadUrlQuery(
      $filePath: String!
      $contentType: String!
    ) {
      getUploadUrl(filePath: $filePath, contentType: $contentType) {
        uploadUrl
        blobName
      }
    }
  `;

  type GetUploadUrlQueryType = {
    response: {
      getUploadUrl: {
        uploadUrl: string;
        blobName: string;
      } | null;
    };
    variables: {
      filePath: string;
      contentType: string;
    };
  };

  const uploadProfileImage = async (file: File): Promise<string> => {
    const timestamp = Date.now();
    const fileName = `users/${timestamp}_${file.name}`;

    const uploadData = await fetchQuery<GetUploadUrlQueryType>(
      environment,
      GetUploadUrlQuery,
      {
        filePath: fileName,
        contentType: file.type,
      }
    ).toPromise();

    const uploadUrl = uploadData?.getUploadUrl?.uploadUrl;
    const blobName = uploadData?.getUploadUrl?.blobName;

    if (!uploadUrl || !blobName) {
      throw new Error("Unable to get upload URL.");
    }

    const uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });

    if (!uploadResponse.ok) {
      throw new Error(`Failed to upload file: ${file.name}`);
    }

    return blobName;
  };

  const onSubmit = async (values: CreateUserFormValues) => {
    if (values.password1 !== values.password2) {
      showAlert("Passwords do not match", "warning");
      return;
    }

    const roleToSend: RoleOption = "CLIENT";
    const tenantId =
      roleToSend === "CLIENT" ? values.tenantId || undefined : undefined;

    let imageBlob: string | undefined;

    try {
      if (profileFile) {
        setIsUploading(true);
        imageBlob = await uploadProfileImage(profileFile);
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Error uploading profile image";
      showAlert(message, "error");
      setIsUploading(false);
      return;
    }

    commitCreate({
      variables: {
        input: {
          firstName: values.firstName,
          email: values.email,
          password1: values.password1,
          password2: values.password2,
          role: roleToSend,
          tenantId,
          image: imageBlob,
        },
      },
      onCompleted: (response) => {
        const payload = response.createUser;
        if (payload?.success) {
          showAlert(payload.message ?? "User created", "success");
          navigate("/users/list", { state: { refresh: true } });
        } else {
          showAlert(payload?.message ?? "Error creating user", "error");
        }
        setIsUploading(false);
      },
      onError: (error) => {
        showAlert(error.message, "error");
        setIsUploading(false);
      },
    });
  };

  return (
    <Layout>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="w-full max-w-4xl space-y-6"
      >
        <SparkPageHeader
          eyebrow="System"
          title="Create user"
          support="Add a client account and optional profile image for the active workspace."
          action={
            <Link to="/users/list" className="spark-btn-ghost">
              <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Back to list
            </Link>
          }
        />

        <section className="spark-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2
              className="font-semibold text-base m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Basic information
            </h2>
            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Required fields
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormInputText
              control={control}
              name="firstName"
              placeholder="Enter name"
              label="First Name"
              rules={{ required: "First name is required" }}
            />
            <FormInputText
              control={control}
              name="email"
              placeholder="Enter email"
              label="Email"
              type="email"
              rules={{ required: "Email is required" }}
            />

            <FormInputText
              control={control}
              name="password1"
              label="Password"
              placeholder="Enter a secure password"
              type="password"
              rules={{ required: "Password is required" }}
            />

            <FormInputText
              control={control}
              name="password2"
              label="Confirm password"
              placeholder="Re-enter your password"
              type="password"
              rules={{
                required: "Please confirm your password",
                validate: (value) =>
                  value === password1 || "Passwords do not match",
              }}
            />
          </div>
        </section>

        <section className="spark-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="create-user-profile-image"
              className="font-semibold text-base"
              style={{ color: "var(--spark-text)" }}
            >
              Profile image
            </label>
            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Optional
            </span>
          </div>

          <div className="space-y-2">
            <input
              id="create-user-profile-image"
              type="file"
              accept="image/*"
              className="spark-input w-full rounded-lg px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:px-2.5 file:py-1 file:text-xs file:font-medium file:bg-[rgba(var(--spark-ink-rgb),0.08)] file:text-[var(--spark-text)] file:cursor-pointer cursor-pointer"
              onChange={(e) => setProfileFile(e.target.files?.[0] ?? null)}
            />
            {profilePreview ? (
              <div className="pt-2 flex items-center gap-3">
                <div
                  className="w-16 h-16 rounded-full overflow-hidden shrink-0"
                  style={{
                    border: "1px solid var(--spark-border)",
                    background: "var(--spark-surface-2)",
                  }}
                >
                  <img
                    src={profilePreview}
                    alt="Profile preview"
                    className="w-full h-full object-cover"
                  />
                </div>
                <button
                  type="button"
                  className="spark-btn-ghost text-xs !px-3 !py-1.5"
                  onClick={() => setProfileFile(null)}
                  disabled={isSubmitting || isCreating || isUploading}
                >
                  Remove
                </button>
              </div>
            ) : null}
            <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
              Optional. This image will be used as the user profile picture.
            </p>
          </div>
        </section>

        <div className="pt-1 flex items-center justify-end gap-2">
          <Link className="spark-btn-ghost" to="/users/list">
            <XCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            Cancel
          </Link>
          <button
            type="submit"
            className="spark-btn-primary"
            disabled={isSubmitting || isCreating || isUploading}
          >
            {isSubmitting || isCreating || isUploading ? (
              <>
                <Loader2
                  className="w-4 h-4 animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Saving…
              </>
            ) : (
              <>
                <SaveIcon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Create user
              </>
            )}
          </button>
        </div>
      </form>
    </Layout>
  );
};

export default CreateUser;
